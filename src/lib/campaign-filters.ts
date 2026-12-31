/**
 * Filtri delle comunicazioni inviate: funzioni pure per stato (bozza,
 * programmata, in invio, inviata, annullata) e testo libero su titolo e
 * oggetto. Le righe restano nell'ordine ricevuto. Nessun accesso a Firestore.
 */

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
};

export type NormalizedCampaignFilters = {
  q: string;
  status: CampaignStatus | "";
};

function cleanStatus(value: any): CampaignStatus | "" {
  const raw = String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return CAMPAIGN_STATUSES.some((status) => status.value === raw) ? (raw as CampaignStatus) : "";
}

/** Normalizza i filtri delle comunicazioni: testo senza spazi esterni e stato noto. */
export function normalizeCampaignFilters(input: CampaignFilters = {}): NormalizedCampaignFilters {
  return {
    q: String(input.testo ?? input.q ?? "").trim(),
    status: cleanStatus(input.stato ?? input.status),
  };
}

/** Vero se almeno un filtro delle comunicazioni è impostato. */
export function hasCampaignFilters(filters: CampaignFilters = {}): boolean {
  const normalized = normalizeCampaignFilters(filters);
  return Boolean(normalized.q || normalized.status);
}

/** Applica i filtri delle comunicazioni alle righe caricate, conservandone l'ordine. */
export function filterCampaigns(messages: any[] = [], filters: CampaignFilters = {}): any[] {
  const normalized = normalizeCampaignFilters(filters);
  const needle = normalized.q.toLowerCase();
  return (messages || []).filter((message) => {
    if (!message) return false;
    if (normalized.status && cleanStatus(message.status) !== normalized.status) return false;
    if (needle) {
      const fields = [message.title, message.subject];
      if (!fields.some((field) => String(field ?? "").toLowerCase().includes(needle))) return false;
    }
    return true;
  });
}
