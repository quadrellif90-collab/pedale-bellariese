/**
 * Filtri delle comunicazioni inviate: funzioni pure per stato (bozza,
 * programmata, in invio, inviata, annullata), testo libero su titolo e
 * oggetto e periodo (dal/al) sulla data mostrata della comunicazione
 * (programmazione, invio o creazione) in Europe/Rome. Le righe restano
 * nell'ordine ricevuto. Nessun accesso a Firestore.
 */

import { asDate, todayInRome } from "./utils";

export const CAMPAIGN_STATUSES = [
  { value: "bozza", label: "Bozza" },
  { value: "programmata", label: "Programmata" },
  { value: "in_invio", label: "In invio" },
  { value: "inviata", label: "Inviata" },
  { value: "annullata", label: "Annullata" },
] as const;

export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number]["value"];

export type CampaignFilters = {
  q?: string;
  status?: string;
  testo?: string;
  stato?: string;
  dal?: string;
  al?: string;
  from?: string;
  to?: string;
};

export type NormalizedCampaignFilters = {
  q: string;
  status: CampaignStatus | "";
  from: string;
  to: string;
};

function cleanDate(value: any): string {
  const raw = String(value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return "";
  const dt = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toISOString().slice(0, 10) === raw ? raw : "";
}

function cleanStatus(value: any): CampaignStatus | "" {
  const raw = String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return CAMPAIGN_STATUSES.some((status) => status.value === raw) ? (raw as CampaignStatus) : "";
}

/** Normalizza i filtri delle comunicazioni: testo senza spazi esterni, stato noto e periodo `dal`/`al`. */
export function normalizeCampaignFilters(input: CampaignFilters = {}): NormalizedCampaignFilters {
  return {
    q: String(input.testo ?? input.q ?? "").trim(),
    status: cleanStatus(input.stato ?? input.status),
    from: cleanDate(input.dal ?? input.from),
    to: cleanDate(input.al ?? input.to),
  };
}

/** Vero se almeno un filtro delle comunicazioni è impostato. */
export function hasCampaignFilters(filters: CampaignFilters = {}): boolean {
  const normalized = normalizeCampaignFilters(filters);
  return Boolean(normalized.q || normalized.status || normalized.from || normalized.to);
}

/** Data mostrata della comunicazione: programmazione se programmata, altrimenti invio o creazione. */
function campaignDisplayedDay(message: any): string {
  const when =
    message?.status === "programmata" && message?.scheduledAt
      ? message.scheduledAt
      : message?.sentAt || message?.createdAt;
  const date = asDate(when);
  return date ? todayInRome(date) : "";
}

/** Applica i filtri delle comunicazioni alle righe caricate, conservandone l'ordine. */
export function filterCampaigns(messages: any[] = [], filters: CampaignFilters = {}): any[] {
  const normalized = normalizeCampaignFilters(filters);
  const needle = normalized.q.toLowerCase();
  return (messages || []).filter((message) => {
    if (!message) return false;
    if (normalized.status && cleanStatus(message.status) !== normalized.status) return false;
    if (normalized.from || normalized.to) {
      const day = campaignDisplayedDay(message);
      if (!day) return false;
      if (normalized.from && day < normalized.from) return false;
      if (normalized.to && day > normalized.to) return false;
    }
    if (needle) {
      const fields = [message.title, message.subject];
      if (!fields.some((field) => String(field ?? "").toLowerCase().includes(needle))) return false;
    }
    return true;
  });
}
