import ExcelJS from "exceljs";
import type { ExportColumn, ExportRow } from "./exports";

export type XlsxSheet = { name: string; columns: ExportColumn[]; rows: ExportRow[] };

/**
 * Foglio di calcolo XLSX con più fogli: ogni foglio usa le stesse colonne e
 * righe del CSV, importi numerici con due decimali, così il file si può
 * sommare o girare al fornitore.
 */
export async function buildXlsxWorkbook(sheets: XlsxSheet[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  for (const sheet of sheets) {
    const ws = wb.addWorksheet(sheet.name);
    ws.columns = sheet.columns.map((c) => ({
      header: c.header,
      key: c.key,
      width: c.width || Math.max(14, c.header.length + 4),
    }));
    for (const row of sheet.rows) ws.addRow(row);
    // Formato valuta applicato alle celle (non solo alla colonna): resta leggibile
    // anche se il foglio viene riletto o riordinato.
    sheet.columns.forEach((c, index) => {
      if (c.money) ws.getColumn(index + 1).numFmt = "#,##0.00";
    });
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Foglio di calcolo XLSX con un solo foglio (elenchi del gestionale). */
export async function buildXlsxBuffer(sheetName: string, columns: ExportColumn[], rows: ExportRow[]): Promise<Buffer> {
  return buildXlsxWorkbook([{ name: sheetName, columns, rows }]);
}
