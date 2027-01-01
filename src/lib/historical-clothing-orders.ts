/**
 * Parser ordini storici vestiario (elenco materiale tecnico 2027): righe
 * gia estratte da PDF/Excel, nessuna scrittura. Formati accettati:
 * - oggetti {socio|member, articolo|article, taglia|size, quantita|qty,
 *   prezzo|price, variazione|variation}
 * - testo delimitato da | ; o tab: socio | articolo | taglia | qty | prezzo | variazione
 * - testo libero con articolo noto del catalogo, taglia, quantita "x2" e
 *   prezzo "45,00 €"; il socio puo precedere con "Socio:" o stare prima di "|".
 * Anteprima: totali per articolo/taglia (file distributore), per socio,
 * errori riga per riga. Dati personali restano fuori da Git/test.
 */
export type HistoricalOrderLine = {
  member: string; article: string; size: string; qty: number;
  unitPriceCents: number; variation: string; lineTotalCents: number;
};
export type HistoricalPreview = {
  lines: HistoricalOrderLine[];
  errors: Array<{ row: number; reason: string }>;
  members: Array<{ member: string; items: number; totalCents: number }>;
  byArticleSize: Array<{ article: string; size: string; qty: number; totalCents: number }>;
  totalItems: number; totalCents: number;
};

const SIZES = ["2XS","XS","S","M","L","XL","2XL","3XL","S-M","L-XL"];
function cents(v: any): number {
  if (typeof v === "number") return Math.round(v * 100);
  const s = String(v ?? "").replace(/[€\s]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}
function qtyOf(v: any): number {
  const n = Number(String(v ?? "").replace(/[x×]/i, "").trim());
  return Number.isInteger(n) && n > 0 && n <= 99 ? n : 0;
}
function norm(s: any) { return String(s ?? "").trim().replace(/\s+/g, " "); }

function fromObject(row: any): HistoricalOrderLine | null {
  const member = norm(row.socio ?? row.member ?? row.nome ?? row.name);
  const article = norm(row.articolo ?? row.article ?? row.capo ?? row.garment);
  const size = norm(row.taglia ?? row.size ?? row.variante ?? row.variant).toUpperCase();
  const qty = qtyOf(row.quantita ?? row.quantità ?? row.qty ?? row.qta ?? 1);
  const unitPriceCents = cents(row.prezzo ?? row.price ?? row.prezzoUnitario ?? row.unitPrice);
  if (!member || !article || !qty) return null;
  const variationCents = /\+ ?5|variazion/i.test(String(row.variazione ?? row.variation ?? "")) ? 500 : 0;
  return { member, article, size, qty, unitPriceCents, variation: norm(row.variazione ?? row.variation),
    lineTotalCents: qty * (unitPriceCents + variationCents) };
}

function fromText(line: string, knownArticles: string[]): HistoricalOrderLine | null {
  const parts = line.split(/[|;\t]/).map(norm).filter(Boolean);
  if (parts.length >= 4) {
    return fromObject({ socio: parts[0], articolo: parts[1], taglia: parts[2],
      quantita: parts[3], prezzo: parts[4], variazione: parts[5] });
  }
  const article = [...knownArticles].sort((a, b) => b.length - a.length)
    .find((a) => line.toLowerCase().includes(a.toLowerCase()));
  if (!article) return null;
  const rest = line.slice(line.toLowerCase().indexOf(article.toLowerCase()) + article.length);
  const size = SIZES.find((s) => new RegExp(`(^|[^A-Z0-9-])${s}([^A-Z0-9-]|$)`).test(rest.toUpperCase())) || "";
  const qty = qtyOf(rest.match(/[x×]\s*(\d{1,2})/i)?.[1] ?? 1);
  const price = rest.match(/(\d{1,3}(?:[.,]\d{2})?)\s*€/)?.[1];
  const prefix = line.slice(0, line.toLowerCase().indexOf(article.toLowerCase()));
  const member = norm(prefix.replace(/^socio\s*:\s*/i, "").replace(/[-–:]$/, ""));
  if (!member || !qty) return null;
  const variation = /fondello top|aragon|\+ ?2 ?cm|variazion/i.test(line)
    ? norm(line.match(/(fondello top|aragon|\+ ?2 ?cm[^,;|]*|variazion[^,;|]*)/i)?.[1]) : "";
  return fromObject({ socio: member, articolo: article, taglia: size, quantita: qty, prezzo: price, variazione: variation });
}

export function parseHistoricalClothingOrders(
  input: Array<any> | string, knownArticles: string[] = [],
): HistoricalPreview {
  const rows: any[] = typeof input === "string"
    ? input.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : input;
  const lines: HistoricalOrderLine[] = [];
  const errors: HistoricalPreview["errors"] = [];
  rows.forEach((row, i) => {
    if (typeof row === "string" && /^(socio|nome)\b.*(articolo|capo)/i.test(row)) return; // intestazione
    const parsed = typeof row === "string" ? fromText(row, knownArticles) : fromObject(row);
    if (!parsed) errors.push({ row: i + 1, reason: "riga non riconosciuta (socio/articolo/quantita)" });
    else lines.push(parsed);
  });
  const memberMap = new Map<string, { member: string; items: number; totalCents: number }>();
  const articleMap = new Map<string, { article: string; size: string; qty: number; totalCents: number }>();
  for (const l of lines) {
    const m = memberMap.get(l.member) || { member: l.member, items: 0, totalCents: 0 };
    m.items += l.qty; m.totalCents += l.lineTotalCents; memberMap.set(l.member, m);
    const key = `${l.article}\u0000${l.size}`;
    const a = articleMap.get(key) || { article: l.article, size: l.size, qty: 0, totalCents: 0 };
    a.qty += l.qty; a.totalCents += l.lineTotalCents; articleMap.set(key, a);
  }
  return {
    lines, errors,
    members: [...memberMap.values()].sort((a, b) => a.member.localeCompare(b.member)),
    byArticleSize: [...articleMap.values()].sort((a, b) => a.article.localeCompare(b.article) || a.size.localeCompare(b.size)),
    totalItems: lines.reduce((s, l) => s + l.qty, 0),
    totalCents: lines.reduce((s, l) => s + l.lineTotalCents, 0),
  };
}
