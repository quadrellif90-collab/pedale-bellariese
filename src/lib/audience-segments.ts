/**
 * Segmenti di pubblico riutilizzabili del composer delle comunicazioni.
 * Funzioni pure (senza Firestore): normalizzano i filtri prima di salvarli in
 * `audience_segments` e li riapplicano ai campi del composer con un clic.
 */

export const AUDIENCE_KINDS = ["members", "members_mailing", "mailing", "staff"] as const;
export const AUDIENCE_STATUSES = ["attivo", "tutti"] as const;
export const AUDIENCE_FILTERS = ["all", "cert_expiring", "cert_missing", "membership_unpaid", "tag", "event"] as const;

export type AudienceKind = (typeof AUDIENCE_KINDS)[number];
export type AudienceStatus = (typeof AUDIENCE_STATUSES)[number];
export type AudienceFilter = (typeof AUDIENCE_FILTERS)[number];

export const AUDIENCE_SEGMENT_NAME_MAX = 80;
export const AUDIENCE_SEGMENT_TAG_MAX = 50;

export type AudienceSegment = {
  name: string;
  audienceKind: AudienceKind;
  audienceStatus: AudienceStatus;
  audienceFilter: AudienceFilter;
  audienceTag: string;
  audienceEvent: string;
  audienceEventTitle: string;
  includeSubscribers: boolean;
};

export type AudienceSegmentFormValues = {
  kind: AudienceKind;
  status: AudienceStatus;
  filter: AudienceFilter;
  tag: string;
  event: string;
  includeSubscribers: boolean;
};

export type AudienceSegmentInput = {
  name?: unknown;
  audienceKind?: unknown;
  audienceStatus?: unknown;
  audienceFilter?: unknown;
  audienceTag?: unknown;
  audienceEvent?: unknown;
  audienceEventTitle?: unknown;
  includeSubscribers?: unknown;
};

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  const raw = String(value ?? "").trim();
  return (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
}

function hasValue<T extends string>(value: unknown, allowed: readonly T[]): boolean {
  return (allowed as readonly string[]).includes(String(value ?? "").trim());
}

/** Normalizza e valida i filtri del pubblico prima di salvarli come segmento. */
export function buildAudienceSegment(input: AudienceSegmentInput): { ok: true; segment: AudienceSegment } | { ok: false; error: string } {
  const name = String(input?.name ?? "").replace(/\s+/g, " ").trim();
  if (!name) return { ok: false, error: "Dai un nome al segmento." };
  if (name.length > AUDIENCE_SEGMENT_NAME_MAX) return { ok: false, error: `Il nome del segmento supera ${AUDIENCE_SEGMENT_NAME_MAX} caratteri.` };

  const audienceKind = pick(input?.audienceKind, AUDIENCE_KINDS, "members");
  const forMembers = audienceKind === "members" || audienceKind === "members_mailing";
  const audienceStatus: AudienceStatus = forMembers ? pick(input?.audienceStatus, AUDIENCE_STATUSES, "attivo") : "attivo";
  const audienceFilter: AudienceFilter = forMembers ? pick(input?.audienceFilter, AUDIENCE_FILTERS, "all") : "all";
  const audienceTag = audienceFilter === "tag" ? String(input?.audienceTag ?? "").trim().slice(0, AUDIENCE_SEGMENT_TAG_MAX) : "";
  const audienceEvent = audienceFilter === "event" ? String(input?.audienceEvent ?? "").trim() : "";
  if (audienceFilter === "tag" && !audienceTag) return { ok: false, error: "Indica il tag da usare per il segmento." };
  if (audienceFilter === "event" && !audienceEvent) return { ok: false, error: "Scegli l'evento da usare per il segmento." };
  const includeSubscribers =
    audienceKind === "members_mailing" ? true : forMembers ? Boolean(input?.includeSubscribers) : false;

  return {
    ok: true,
    segment: {
      name,
      audienceKind,
      audienceStatus,
      audienceFilter,
      audienceTag,
      audienceEvent,
      audienceEventTitle: audienceFilter === "event" ? String(input?.audienceEventTitle ?? "").trim().slice(0, 160) : "",
      includeSubscribers,
    },
  };
}

/** Valori dei campi del composer (tipo destinatari, stato, filtro, tag, evento,
 *  mailing list) da riempire applicando un segmento salvato. */
export function applyAudienceSegment(segment: AudienceSegmentInput | null | undefined): AudienceSegmentFormValues {
  const s = segment || {};
  const kind = hasValue(s.audienceKind, AUDIENCE_KINDS) ? (String(s.audienceKind) as AudienceKind) : "members";
  const forMembers = kind === "members" || kind === "members_mailing";
  const filter = forMembers && hasValue(s.audienceFilter, AUDIENCE_FILTERS) ? (String(s.audienceFilter) as AudienceFilter) : "all";
  return {
    kind,
    status: forMembers && hasValue(s.audienceStatus, AUDIENCE_STATUSES) ? (String(s.audienceStatus) as AudienceStatus) : "attivo",
    filter,
    tag: filter === "tag" ? String(s.audienceTag ?? "") : "",
    event: filter === "event" ? String(s.audienceEvent ?? "") : "",
    includeSubscribers: kind === "members_mailing" ? true : forMembers && Boolean(s.includeSubscribers),
  };
}

/** Converte il segmento nell'oggetto `audience` usato da `resolveAudience` e
 *  da `audienceLabel` (stessa forma dei filtri di una comunicazione). */
export function segmentToAudience(segment: AudienceSegmentInput | null | undefined): Record<string, any> {
  const s = segment || {};
  const values = applyAudienceSegment(s);
  const audience: Record<string, any> = { kind: values.kind === "members_mailing" ? "members" : values.kind };
  if (values.kind === "members" || values.kind === "members_mailing") {
    audience.status = values.status;
    audience.filter = values.filter;
    if (values.filter === "tag") audience.tag = values.tag;
    if (values.filter === "event") {
      audience.event_id = values.event;
      audience.event_title = String(s.audienceEventTitle ?? "");
    }
    audience.includeSubscribers = values.includeSubscribers;
  }
  return audience;
}
