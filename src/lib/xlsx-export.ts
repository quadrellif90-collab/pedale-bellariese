import ExcelJS from "exceljs";
import type { ExportColumn, ExportRow } from "./exports";

export type XlsxSheet = { name: string; columns: ExportColumn[]; rows: ExportRow[] };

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

/**
 * Workbook professionale: intestazioni brand, filtri, freeze panes,
 * righe alternate, totali evidenziati, formule sui totali calcolabili,
 * stampa landscape fit-to-width con intestazione ripetuta.
 */
export async function buildXlsxWorkbook(sheets: XlsxSheet[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Pedale Bellariese";
  wb.created = new Date();
  for (const sheet of sheets) {
    const ws = wb.addWorksheet(sheet.name.slice(0, 31), {
      views: [{ state: "frozen", xSplit: sheet.name === "Ordini soci" ? 2 : 0, ySplit: 1 }],
      pageSetup: {
        orientation: sheet.columns.length > 6 ? "landscape" : "portrait",
        paperSize: 9,
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        printTitlesRow: "1:1",
      },
    });
    ws.pageSetup.margins = { left: 0.25, right: 0.25, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 };
    ws.headerFooter.oddHeader = `&C&10Pedale Bellariese · ${sheet.name}`;
    ws.headerFooter.oddFooter = "&C&9Pagina &P di &N";
    ws.columns = sheet.columns.map((c) => ({
      header: c.header,
      key: c.key,
      width: c.width || Math.max(14, c.header.length + 4),
    }));
    const header = ws.getRow(1);
    header.height = 34;
    header.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF102A43" } };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.border = { bottom: { style: "medium", color: { argb: "FF00A6C8" } } };
    });
    if (sheet.columns.length && sheet.rows.length) {
      ws.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: Math.max(1, sheet.rows.length + 1), column: sheet.columns.length },
      };
    }

    const keyIndex = new Map(sheet.columns.map((column, index) => [column.key, index + 1]));
    sheet.rows.forEach((row, rowIndex) => {
      const excelRow = ws.addRow(row);
      const total = isTotalRow(row);
      excelRow.height = total ? 24 : 20;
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
          horizontal: column?.money || typeof cell.value === "number" ? "right" : "left",
        };
        cell.border = {
          bottom: { style: total ? "medium" : "thin", color: { argb: total ? "FF00A6C8" : "FFD9E2EC" } },
        };
        if (column?.money) cell.numFmt = '€ #,##0.00';
      });

      // Formule vive: totale riga distributore e totali colonna.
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
