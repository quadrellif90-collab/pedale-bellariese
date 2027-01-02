import ExcelJS from "exceljs";
import type { ExportColumn, ExportRow } from "./exports";

export type XlsxSheet = {
  name: string;
  columns: Array<ExportColumn & { align?: "left" | "center" | "right" }>;
  rows: ExportRow[];
};

function columnLetter(index: number): string {
  let value = index;
  let letters = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    letters = String.fromCharCode(65 + remainder) + letters;
    value = Math.floor((value - 1) / 26);
  }
  return letters;
}

function isTotalRow(row: ExportRow): boolean {
  return Object.values(row || {}).some((value) => String(value || "").trim().toUpperCase() === "TOTALE");
}

function wrappedLineCount(value: unknown, width: number): number {
  const text = String(value ?? "");
  if (!text) return 1;
  const chars = Math.max(4, Math.floor(width - 1));
  return text.split(/\r?\n/).reduce((sum, paragraph) => {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (!words.length) return sum + 1;
    let lines = 1;
    let current = 0;
    for (const word of words) {
      const chunks = Math.max(1, Math.ceil(word.length / chars));
      if (!current) {
        lines += chunks - 1;
        current = word.length % chars || chars;
      } else if (current + 1 + word.length <= chars) {
        current += 1 + word.length;
      } else {
        lines += chunks;
        current = word.length % chars || chars;
      }
    }
    return sum + lines;
  }, 0);
}

function estimatedRowHeight(values: unknown[], columns: XlsxSheet["columns"], minimum: number): number {
  const lines = Math.max(1, ...values.map((value, index) => wrappedLineCount(value, columns[index]?.width || 16)));
  return Math.min(180, Math.max(minimum, lines * 12.8 + 6));
}

/**
 * Workbook professionale e leggibile anche in stampa:
 * - righe/intestazioni con altezza calcolata sul wrap (niente testo tagliato);
 * - fogli larghi stampati su più pagine in larghezza, mai schiacciati in una;
 * - titoli riga/colonna ripetuti, area di stampa, filtri senza riga totale;
 * - freeze panes, formule totali, euro e allineamenti coerenti.
 */
export async function buildXlsxWorkbook(sheets: XlsxSheet[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Pedale Bellariese";
  wb.created = new Date();
  for (const sheet of sheets) {
    const totalWidth = sheet.columns.reduce((sum, column) => sum + Number(column.width || 16), 0);
    const landscape = sheet.columns.length > 5 || totalWidth > 92;
    // A4 leggibile: circa 145 unità colonna per pagina landscape, 92 portrait.
    const fitToWidth = Math.max(1, Math.ceil(totalWidth / (landscape ? 145 : 92)));
    const repeatColumns = sheet.name === "Ordini soci" ? 2 : fitToWidth > 1 ? 1 : 0;
    const ws = wb.addWorksheet(sheet.name.slice(0, 31), {
      views: [{ state: "frozen", xSplit: repeatColumns, ySplit: 1, showGridLines: false }],
      pageSetup: {
        orientation: landscape ? "landscape" : "portrait",
        paperSize: 9,
        fitToPage: true,
        fitToWidth,
        fitToHeight: 0,
        horizontalCentered: fitToWidth === 1,
        pageOrder: "overThenDown",
        printTitlesRow: "1:1",
        ...(repeatColumns ? { printTitlesColumn: `A:${columnLetter(repeatColumns)}` } : {}),
        ...(sheet.columns.length && !sheet.name.includes("'") ? { printArea: `A1:${columnLetter(sheet.columns.length)}${Math.max(1, sheet.rows.length + 1)}` } : {}),
      },
      properties: { tabColor: { argb: "FF102A43" } },
    });
    ws.pageSetup.margins = { left: 0.28, right: 0.28, top: 0.45, bottom: 0.45, header: 0.22, footer: 0.22 };
    ws.headerFooter.oddHeader = `&C&10Pedale Bellariese · ${sheet.name}`;
    ws.headerFooter.oddFooter = "&C&9Pagina &P di &N";
    ws.columns = sheet.columns.map((c) => ({
      header: c.header,
      key: c.key,
      width: c.width || Math.max(14, c.header.length + 4),
    }));
    const header = ws.getRow(1);
    header.height = estimatedRowHeight(sheet.columns.map((column) => column.header), sheet.columns, 36);
    header.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF102A43" } };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.border = { bottom: { style: "medium", color: { argb: "FF00A6C8" } } };
    });
    const lastDataRow = sheet.rows.length && isTotalRow(sheet.rows[sheet.rows.length - 1])
      ? sheet.rows.length
      : sheet.rows.length + 1;
    if (sheet.columns.length && lastDataRow > 1) {
      ws.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: lastDataRow, column: sheet.columns.length },
      };
    }

    const keyIndex = new Map(sheet.columns.map((column, index) => [column.key, index + 1]));
    sheet.rows.forEach((row, rowIndex) => {
      const excelRow = ws.addRow(row);
      const total = isTotalRow(row);
      excelRow.height = estimatedRowHeight(
        sheet.columns.map((column) => row[column.key]),
        sheet.columns,
        total ? 25 : 21,
      );
      excelRow.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
        const column = sheet.columns[columnNumber - 1];
        cell.font = { bold: total, size: 10, color: { argb: total ? "FF102A43" : "FF1F2933" } };
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: total ? "FFD9F2F8" : rowIndex % 2 ? "FFF3F6F8" : "FFFFFFFF" },
        };
        cell.alignment = {
          vertical: "middle",
          wrapText: true,
          horizontal: column?.align || (column?.money || typeof cell.value === "number" ? "right" : "left"),
        };
        cell.border = {
          bottom: { style: total ? "medium" : "thin", color: { argb: total ? "FF00A6C8" : "FFD9E2EC" } },
        };
        const summaryMoney = column?.key === "valore" && /totale|supplemento/i.test(String(row.voce || ""));
        if (column?.money || summaryMoney) cell.numFmt = '€ #,##0.00';
      });

      const quantityCol = keyIndex.get("quantita") || keyIndex.get("pezzi");
      const priceCol = keyIndex.get("prezzoUnitario");
      const totalCol = keyIndex.get("totale");
      if (!total && quantityCol && priceCol && totalCol) {
        excelRow.getCell(totalCol).value = {
          formula: `${columnLetter(quantityCol)}${excelRow.number}*${columnLetter(priceCol)}${excelRow.number}`,
          result: Number(row.totale || 0),
        } as any;
      }
      if (total && rowIndex > 0) {
        for (const key of ["quantita", "pezzi", "totale"]) {
          const col = keyIndex.get(key);
          if (!col) continue;
          const letter = columnLetter(col);
          excelRow.getCell(col).value = {
            formula: `SUM(${letter}2:${letter}${excelRow.number - 1})`,
            result: Number(row[key] || 0),
          } as any;
        }
      }
    });
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function buildXlsxBuffer(sheetName: string, columns: ExportColumn[], rows: ExportRow[]): Promise<Buffer> {
  return buildXlsxWorkbook([{ name: sheetName, columns, rows }]);
}
