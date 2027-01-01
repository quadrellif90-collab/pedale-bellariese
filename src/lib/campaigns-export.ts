/**
 * Export delle comunicazioni inviate: colonne e righe del file CSV/XLSX con le
 * stesse comunicazioni filtrate per stato, periodo e testo della pagina
 * /gestione/comunicazioni, ordinate dalla più recente, con i conteggi di
 * consegne, aperture e click. Funzione pura senza accesso a Firestore.
 */

import type { ExportColumn, ExportRow } from "./exports";
import { CAMPAIGN_STATUSES, filterCampaigns, type CampaignFilters } from "./campaign-filters";
import { formatDateTime, parseJson } from "./utils";

const CATEGORY_LABELS: Record<string, string> = {
  informativa: "Informativa",
  servizio: "Di servizio",
  marketing: "Marketing",
};

export const CAMPAIGN_COLUMNS: ExportColumn[] = [
  { header: "Data", key: "date", width: 18 },
  { header: "Titolo", key: "title", width: 32 },
  { header: "Oggetto", key: "subject", width: 36 },
  { header: "Tipo", key: "category", width: 14 },
  { header: "Canali", key: "channels", width: 22 },
  { header: "Stato", key: "status", width: 14 },
  { header: "Inviate", key: "sent", width: 10 },
  { header: "Fallite", key: "failed", width: 10 },
  { header: "In coda", key: "queued", width: 10 },
  { header: "Aperture", key: "opened", width: 10 },
  { header: "Click", key: "clicked", width: 10 },
];

function cleanStatus(value: any): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function campaignCategoryLabel(value: any): string {
  const raw = String(value ?? "").trim().toLowerCase();
  return CATEGORY_LABELS[raw] || String(value ?? "").trim();
}

function campaignStatusLabel(value: any): string {
  const raw = cleanStatus(value);
  return CAMPAIGN_STATUSES.find((status) => status.value === raw)?.label || String(value ?? "").trim();
}

function campaignChannels(value: any): string {
  if (Array.isArray(value)) {
    return value
      .map((channel) => String(channel ?? "").trim())
      .filter(Boolean)
      .join(", ");
  }
  return String(value ?? "").trim();
}

function campaignDate(message: any): string {
  const status = cleanStatus(message?.status);
  const scheduled = status === "programmata" ? message?.scheduledAt || message?.scheduled_at : "";
  const when =
    scheduled || message?.sentAt || message?.sent_at || message?.createdAt || message?.created_at || "";
  return when ? formatDateTime(when) : "";
}

function statNumber(value: any): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Righe dell'export comunicazioni: stessi filtri e ordinamento della pagina Comunicazioni. */
export function buildCampaignsExport(messages: any[] = [], filters: CampaignFilters = {}): ExportRow[] {
  const sorted = [...(messages || [])].sort((a, b) =>
    String(b?.createdAt || b?.created_at || "").localeCompare(String(a?.createdAt || a?.created_at || "")),
  );
  return filterCampaigns(sorted, filters).map((message) => {
    const stats = parseJson<any>(message?.stats, {}) || {};
    return {
      date: campaignDate(message),
      title: String(message?.title || ""),
      subject: String(message?.subject || ""),
      category: campaignCategoryLabel(message?.category),
      channels: campaignChannels(message?.channels),
      status: campaignStatusLabel(message?.status),
      sent: statNumber(stats.sent),
      failed: statNumber(stats.failed),
      queued: statNumber(stats.queued),
      opened: statNumber(stats.opened),
      clicked: statNumber(stats.clicked),
    };
  });
}
