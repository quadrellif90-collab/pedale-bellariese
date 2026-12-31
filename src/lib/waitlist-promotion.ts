/**
 * Promozione del primo iscritto in lista d'attesa quando si libera un posto:
 * funzioni pure che selezionano il primo in attesa e compongono l'email di
 * conferma con titolo dell'evento, data e ora in Europe/Rome, luogo e link
 * alla pagina pubblica dell'evento. Nessun accesso a Firestore.
 */

import { asDate, formatDateLong, formatTime, fullName, isValidEmail, normalizeEmail } from "./utils";

const DEFAULT_CLUB_NAME = "Pedale Bellariese";

function cleanText(value: any): string {
  return String(value ?? "").trim();
}

function memberIdOf(registration: any): string {
  return cleanText(registration?.memberId ?? registration?.member_id);
}

/**
 * Primo iscritto in lista d'attesa per ordine di iscrizione (registeredAt),
 * saltando le iscrizioni senza socio. Restituisce null se nessuno è in attesa.
 */
export function selectFirstWaitlisted(registrations: any[] = []): any | null {
  const waiting = (registrations || [])
    .filter(
      (registration) =>
        registration &&
        cleanText(registration.status).toLowerCase() === "lista_attesa" &&
        Boolean(memberIdOf(registration)),
    )
    .sort((a, b) => {
      const aTime = asDate(a?.registeredAt ?? a?.registered_at)?.getTime() || 0;
      const bTime = asDate(b?.registeredAt ?? b?.registered_at)?.getTime() || 0;
      return aTime - bTime || cleanText(a?.id).localeCompare(cleanText(b?.id));
    });
  return waiting[0] || null;
}

/** Vero se l'iscrizione è ancora in lista d'attesa. */
export function isWaitlistRegistration(registration: any): boolean {
  return Boolean(registration) && cleanText(registration?.status).toLowerCase() === "lista_attesa";
}

export type WaitlistPromotionTarget = {
  registrationId: string;
  memberId: string;
  memberName: string;
  email: string;
  userId: string;
};

/**
 * Seleziona il destinatario della promozione manuale dalla lista d'attesa:
 * restituisce i dati di iscrizione e socio solo se l'iscrizione è ancora in
 * `lista_attesa` e ha un socio collegato; altrimenti null.
 */
export function selectWaitlistPromotionTarget(registration: any, member: any = null): WaitlistPromotionTarget | null {
  if (!isWaitlistRegistration(registration)) return null;
  const memberId = cleanText(member?.id ?? memberIdOf(registration));
  if (!memberId) return null;
  const email = normalizeEmail(member?.email);
  const memberName = member ? fullName(member).trim() || email : "";
  return {
    registrationId: cleanText(registration?.id),
    memberId,
    memberName,
    email,
    userId: cleanText(member?.userId ?? member?.user_id),
  };
}

export type WaitlistPromotionEmail = {
  email: string;
  name: string;
  title: string;
  subject: string;
  bodyMd: string;
  eventUrl: string;
  whenLabel: string;
  locationLabel: string;
};

function eventLocationLabel(event: any): string {
  const location = [event?.locationName, event?.address]
    .map((value) => cleanText(value))
    .filter(Boolean)
    .join(" — ");
  return location || "Luogo da definire";
}

function eventPublicUrl(event: any, baseUrl: string): string {
  const base = cleanText(baseUrl).replace(/\/+$/, "");
  const key = cleanText(event?.slug || event?.id);
  if (!base) return key ? `/eventi/${encodeURIComponent(key)}` : "/eventi";
  return key ? `${base}/eventi/${encodeURIComponent(key)}` : `${base}/eventi`;
}

/**
 * Compone l'email di promozione dalla lista d'attesa. Restituisce null se
 * mancano evento o socio o se il socio non ha un'email valida.
 */
export function buildWaitlistPromotionEmail(
  input: { event?: any; member?: any; baseUrl?: string; clubName?: string } = {},
): WaitlistPromotionEmail | null {
  const event = input?.event;
  const member = input?.member;
  if (!event || !member) return null;
  const email = normalizeEmail(member.email);
  if (!email || !isValidEmail(email)) return null;
  const clubName = cleanText(input?.clubName) || DEFAULT_CLUB_NAME;
  const eventTitle = cleanText(event.title) || "Evento";
  const eventUrl = eventPublicUrl(event, input?.baseUrl || "");
  const locationLabel = eventLocationLabel(event);
  const start = asDate(event.startAt ?? event.start_at);
  const allDay = event.allDay === true || event.all_day === true;
  const whenLabel = start
    ? allDay
      ? `${formatDateLong(start.toISOString())} (giornata intera)`
      : `${formatDateLong(start.toISOString())} alle ${formatTime(start.toISOString())} (ora italiana)`
    : "Data da definire";
  const name = fullName(member).trim() || email;
  const title = `Posto confermato: ${eventTitle}`;
  const subject = `${title} · ${clubName}`;
  const bodyMd = `Ciao,

si è liberato un posto per **${eventTitle}** e la tua iscrizione dalla lista d'attesa è stata confermata.

- **Data e ora**: ${whenLabel}
- **Luogo**: ${locationLabel}
- **Dettagli**: [Apri l'evento](${eventUrl})

A presto,
${clubName}`;
  return { email, name, title, subject, bodyMd, eventUrl, whenLabel, locationLabel };
}
