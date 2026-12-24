/**
 * Metriche di aperture e click delle comunicazioni email.
 * Funzioni pure (senza Firestore): il webhook del provider registra gli eventi
 * sulle consegne (`openedAt`/`clickedAt` e contatori), `recomputeMessageStats`
 * aggrega i numeri in `messages.stats` e la tabella del gestionale mostra le
 * percentuali di apertura e click per comunicazione.
 */

export type DeliveryEngagementPatch = {
  openedAt?: string;
  openCount?: number;
  clickedAt?: string;
  clickCount?: number;
};

export type MessageEngagementStats = {
  total: number;
  queued: number;
  sent: number;
  failed: number;
  skipped: number;
  emailSent: number;
  opened: number;
  clicked: number;
  openRate: number;
  clickRate: number;
};

/** Riconosce l'evento di apertura/click dei provider (SendGrid `open`/`click`,
 *  Brevo `open`/`opened`/`uniqueOpened`/`click`) come `opened` o `clicked`. */
export function engagementEventKind(raw: unknown): "opened" | "clicked" | "" {
  const key = String(raw ?? "").toLowerCase().replace(/[^a-z]/g, "");
  if (key === "open" || key === "opened" || key === "uniqueopened" || key === "firstopen") return "opened";
  if (key === "click" || key === "clicked" || key === "uniqueclick" || key === "uniqueclicked" || key === "firstclick") return "clicked";
  return "";
}

/** Percentuale intera (0-100), 0 se il totale è zero. */
export function engagementPercent(part: number, total: number): number {
  const p = Number(part) || 0;
  const t = Number(total) || 0;
  if (t <= 0 || p <= 0) return 0;
  return Math.min(100, Math.round((p / t) * 100));
}

/** Patch per una consegna email quando arriva un evento di apertura o click:
 *  la data resta quella del primo evento, il contatore cresce a ogni evento. */
export function deliveryEngagementPatch(
  delivery: Record<string, any> | null | undefined,
  event: unknown,
  now = new Date().toISOString(),
): DeliveryEngagementPatch | null {
  const kind = engagementEventKind(event);
  if (!kind) return null;
  const row = delivery || {};
  if (kind === "opened") {
    const previous = String(row.openedAt || row.opened_at || "");
    return {
      openedAt: previous || now,
      openCount: (Number(row.openCount ?? row.open_count ?? 0) || 0) + 1,
    };
  }
  const previous = String(row.clickedAt || row.clicked_at || "");
  return {
    clickedAt: previous || now,
    clickCount: (Number(row.clickCount ?? row.click_count ?? 0) || 0) + 1,
  };
}

function hasOpened(row: Record<string, any>): boolean {
  return Number(row?.openCount ?? row?.open_count ?? 0) > 0 || Boolean(row?.openedAt || row?.opened_at);
}

function hasClicked(row: Record<string, any>): boolean {
  return Number(row?.clickCount ?? row?.click_count ?? 0) > 0 || Boolean(row?.clickedAt || row?.clicked_at);
}

/** Stats iniziali (tutte a zero) per una comunicazione appena creata. */
export function emptyMessageStats(): MessageEngagementStats {
  return { total: 0, queued: 0, sent: 0, failed: 0, skipped: 0, emailSent: 0, opened: 0, clicked: 0, openRate: 0, clickRate: 0 };
}

/** Aggrega le consegne di una comunicazione: stati, consegne email inviate e
 *  aperture/click unici (una consegna con almeno un evento) con le percentuali. */
export function messageStatsFromDeliveries(rows: Array<Record<string, any>>): MessageEngagementStats {
  const stats = emptyMessageStats();
  for (const row of rows || []) {
    stats.total++;
    if (row?.status === "in_coda" || row?.status === "in_corso") stats.queued++;
    else if (row?.status === "inviata") stats.sent++;
    else if (row?.status === "fallita") stats.failed++;
    else if (row?.status === "saltata") stats.skipped++;
    if (row?.channel === "email" && row?.status === "inviata") {
      stats.emailSent++;
      if (hasOpened(row)) stats.opened++;
      if (hasClicked(row)) stats.clicked++;
    }
  }
  stats.openRate = engagementPercent(stats.opened, stats.emailSent);
  stats.clickRate = engagementPercent(stats.clicked, stats.emailSent);
  return stats;
}
