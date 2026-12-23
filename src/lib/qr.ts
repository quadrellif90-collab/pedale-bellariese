import qrcode from "qrcode-generator";

/** Matrice del codice QR (true = modulo scuro) per il testo dato, correzione «M». */
export function qrMatrix(text: string, level: "L" | "M" | "Q" | "H" = "M"): boolean[][] {
  const qr = qrcode(0, level);
  qr.addData(String(text || ""), "Byte");
  qr.make();
  const count = qr.getModuleCount();
  const rows: boolean[][] = [];
  for (let r = 0; r < count; r += 1) {
    const row: boolean[] = [];
    for (let c = 0; c < count; c += 1) row.push(Boolean(qr.isDark(r, c)));
    rows.push(row);
  }
  return rows;
}

/**
 * SVG del codice QR: moduli scuri in un solo path, margine di silenzio attorno
 * (4 moduli di default) e bordo netto. Serve per `<img src>` nell'area soci.
 */
export function qrSvg(text: string, opts: { margin?: number; dark?: string; light?: string } = {}): string {
  const matrix = qrMatrix(text);
  const count = matrix.length;
  const margin = Math.max(0, Math.floor(opts.margin ?? 4));
  const size = count + margin * 2;
  const dark = opts.dark || "#001319";
  const light = opts.light || "#ffffff";
  const parts: string[] = [];
  for (let r = 0; r < count; r += 1) {
    for (let c = 0; c < count; c += 1) {
      if (matrix[r][c]) parts.push(`M${c + margin} ${r + margin}h1v1h-1z`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="Codice QR"><rect width="${size}" height="${size}" fill="${light}"/><path d="${parts.join("")}" fill="${dark}"/></svg>`;
}

/** Data URL dell'SVG del QR: si usa in `<img src>` (CSP: `data:`). */
export function qrDataUrl(text: string, opts: { margin?: number; dark?: string; light?: string } = {}): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(qrSvg(text, opts))}`;
}
