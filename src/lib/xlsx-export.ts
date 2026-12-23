import ExcelJS from "exceljs";
import type { ExportColumn, ExportRow } from "./exports";

/**
 * Foglio di calcolo XLSX con le stesse colonne e righe del CSV: importi numerici
 * con due decimali, così il file si può sommare o girare al fornitore.
 */
export async function buildXlsxBuffer(sheetName: string, columns: ExportColumn[], rows: ExportRow[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName);
  ws.columns = columns.map((c) => ({
    header: c.header,
    key: c.key,
    width: c.width || Math.max(14, c.header.length + 4),
  }));
  for (const row of rows) ws.addRow(row);
  // Formato valuta applicato alle celle (non solo alla colonna): resta leggibile
  // anche se il foglio viene riletto o riordinato.
  columns.forEach((c, index) => {
    if (c.money) ws.getColumn(index + 1).numFmt = "#,##0.00";
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
