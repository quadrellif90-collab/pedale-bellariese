/**
 * Stampa della distinta delle comunicazioni filtrate: funzione pura che applica
 * gli stessi filtri per stato, testo e periodo della pagina Comunicazioni e
 * compone intestazione, riepilogo, righe della tabella e nota per il foglio A4.
 * Nessun accesso a Firestore, coperta dai test unitari.
 */

import {
  CAMPAIGN_STATUSES,
  filterCampaigns,
  normalizeCampaignFilters,
  type CampaignFilters,
} from "./campaign-filters";
import { formatDate, formatDateTime, parseJson } from "./utils";

export const CAMPAIGN_PRINT_NOTE = "Documento gestionale non fiscale";
const DEFAULT_CLUB_NAME = "Pedale Bellariese";

const CATEGORY_LABELS: Record<string, string> = {
  informativa: "Informativa",
  servizio: "Di servizio",
  marketing: "Marketing",
};

export type CampaignPrintRow = {
  id: string;
  date: string;
  title: string;
  subject: string;
  category: string;
  channels: string;
  status: string;
  deliveries: string;
};

export type CampaignPrint = {
  clubName: string;
  title: string;
  filterLabels: string[];
  total: string;
  sent: string;
  scheduled: string;
  rows: CampaignPrintRow[];
  note: string;
};

function campaignStatusValue(value: any): string {
  return normalizeCampaignFilters({ stato: value }).status;
}

function campaignStatusLabel(value: any): string {
  const raw = campaignStatusValue(value);
  return CAMPAIGN_STATUSES.find((status) => status.value === raw)?.label || String(value ?? "").trim() || "—";
}

function campaignCategoryLabel(value: any): string {
  const raw = String(value ?? "").trim().toLowerCase();
  return CATEGORY_LABELS[raw] || String(value ?? "").trim() || "—";
}

function campaignChannels(value: any): string {
  if (Array.isArray(value)) {
    const channels = value.map((channel) => String(channel ?? "").trim()).filter(Boolean);
    return channels.length ? channels.join(", ") : "—";
  }
  return String(value ?? "").trim() || "—";
}

function campaignDate(message: any): string {
  const scheduled =
    campaignStatusValue(message?.status) === "programmata"
      ? message?.scheduledAt || message?.scheduled_at
      : "";
  const when =
    scheduled || message?.sentAt || message?.sent_at || message?.createdAt || message?.created_at || "";
  return when ? formatDateTime(when) : "—";
}

function campaignDeliveries(message: any): string {
  const stats = parseJson<any>(message?.stats, {}) || {};
  const sent = Number(stats.sent ?? 0);
  const total = Number(stats.total ?? 0);
  return `${Number.isFinite(sent) ? sent : 0}/${Number.isFinite(total) ? total : 0}`;
}

/**
 * Compone i dati del foglio di stampa della distinta comunicazioni: filtri
 * applicati, numero di comunicazioni, inviate e programmate, righe filtrate
 * ordinate dalla più recente e nota del foglio.
 */
export function buildCampaignPrint(
  input: { messages?: any[]; filters?: CampaignFilters; clubName?: string } = {},
): CampaignPrint {
  const filters = normalizeCampaignFilters(input?.filters || {});
  const sorted = [...(input?.messages || [])].sort((a, b) =>
    String(b?.createdAt || b?.created_at || "").localeCompare(String(a?.createdAt || a?.created_at || "")),
  );
  const filtered = filterCampaigns(sorted, filters);
  const clubName = String(input?.clubName ?? "").trim() || DEFAULT_CLUB_NAME;
  const filterLabels: string[] = [];
  if (filters.status) {
    filterLabels.push(`Stato ${campaignStatusLabel(filters.status)}`);
  }
  if (filters.q) filterLabels.push(`Testo «${filters.q}»`);
  if (filters.from && filters.to) {
    filterLabels.push(`Periodo ${formatDate(filters.from)} – ${formatDate(filters.to)}`);
  } else if (filters.from) {
    filterLabels.push(`Dal ${formatDate(filters.from)}`);
  } else if (filters.to) {
    filterLabels.push(`Al ${formatDate(filters.to)}`);
  }

  const inviate = filtered.filter((message) => campaignStatusValue(message?.status) === "inviata").length;
  const programmate = filtered.filter((message) => campaignStatusValue(message?.status) === "programmata").length;

  return {
    clubName,
    title: `Distinta comunicazioni – ${filterLabels.length ? filterLabels.join(" · ") : "tutte le comunicazioni"}`,
    filterLabels,
    total: String(filtered.length),
    sent: String(inviate),
    scheduled: String(programmate),
    rows: filtered.map((message) => ({
      id: String(message?.id || ""),
      date: campaignDate(message),
      title: String(message?.title || "").trim() || "—",
      subject: String(message?.subject || "").trim() || "—",
      category: campaignCategoryLabel(message?.category),
      channels: campaignChannels(message?.channels),
      status: campaignStatusLabel(message?.status),
      deliveries: campaignDeliveries(message),
    })),
    note: CAMPAIGN_PRINT_NOTE,
  };
}
