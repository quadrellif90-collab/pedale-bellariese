export type OrderPickerVariant = {
  id: string;
  label: string;
  priceCents: number;
  sku?: string;
};

export type OrderPickerItem = {
  campaignItemId: string;
  name: string;
  category?: string;
  description?: string;
  imageUrl?: string;
  priceCents: number;
  maxPerMember?: number;
  variants: OrderPickerVariant[];
};

export type OrderPickerLine = {
  quantity: number;
  variation: string;
};

export type OrderPickerLines = Record<string, OrderPickerLine>;

export function orderPickerKey(campaignItemId: string, variantId: string): string {
  return `${campaignItemId}|${variantId}`;
}

export function clampOrderQuantity(value: unknown, max = 99): number {
  const parsed = Number.parseInt(String(value ?? "0"), 10);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.min(max, parsed));
}

export function normalizePickerSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function filterOrderPickerItems(
  items: OrderPickerItem[],
  query: string,
  category: string,
  selectedOnly: boolean,
  lines: OrderPickerLines,
): OrderPickerItem[] {
  const needle = normalizePickerSearch(query);
  return items.filter((item) => {
    if (category && item.category !== category) return false;
    if (
      selectedOnly &&
      !item.variants.some((variant) => (lines[orderPickerKey(item.campaignItemId, variant.id)]?.quantity || 0) > 0)
    ) {
      return false;
    }
    if (!needle) return true;
    const haystack = normalizePickerSearch(
      [item.name, item.category, item.description, ...item.variants.flatMap((variant) => [variant.label, variant.sku])]
        .filter(Boolean)
        .join(" "),
    );
    return needle.split(/\s+/).every((word) => haystack.includes(word));
  });
}

export function setOrderPickerLine(
  lines: OrderPickerLines,
  campaignItemId: string,
  variantId: string,
  line: OrderPickerLine,
): OrderPickerLines {
  const key = orderPickerKey(campaignItemId, variantId);
  const quantity = clampOrderQuantity(line.quantity);
  const next = { ...lines };
  if (quantity <= 0) delete next[key];
  else next[key] = { quantity, variation: String(line.variation || "").trim() };
  return next;
}

export function moveOrderPickerLine(
  lines: OrderPickerLines,
  campaignItemId: string,
  fromVariantId: string,
  toVariantId: string,
): OrderPickerLines {
  if (!fromVariantId || !toVariantId || fromVariantId === toVariantId) return lines;
  const fromKey = orderPickerKey(campaignItemId, fromVariantId);
  const toKey = orderPickerKey(campaignItemId, toVariantId);
  const source = lines[fromKey];
  if (!source) return lines;
  const target = lines[toKey];
  const next = { ...lines };
  delete next[fromKey];
  next[toKey] = {
    quantity: clampOrderQuantity(source.quantity + (target?.quantity || 0)),
    variation: target?.variation || source.variation,
  };
  return next;
}

export function orderPickerTotals(
  items: OrderPickerItem[],
  lines: OrderPickerLines,
  variationFeeCents = 0,
): { pieces: number; totalCents: number; selectedGarments: number; selectedLines: number } {
  let pieces = 0;
  let totalCents = 0;
  let selectedGarments = 0;
  let selectedLines = 0;
  for (const item of items) {
    let garmentPieces = 0;
    for (const variant of item.variants) {
      const line = lines[orderPickerKey(item.campaignItemId, variant.id)];
      if (!line?.quantity) continue;
      garmentPieces += line.quantity;
      pieces += line.quantity;
      selectedLines += 1;
      totalCents += line.quantity * (variant.priceCents + (line.variation ? variationFeeCents : 0));
    }
    if (garmentPieces > 0) selectedGarments += 1;
  }
  return { pieces, totalCents, selectedGarments, selectedLines };
}
