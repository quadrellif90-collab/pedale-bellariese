/**
 * Piano rate della quota di tesseramento: funzioni pure che compongono le rate
 * (importi e scadenze mensili), calcolano lo stato di ogni rata (da pagare,
 * pagata, scaduta), il saldo residuo e lo stato del pagamento del tesseramento.
 * Nessun accesso a Firestore.
 */

import { todayInRome } from "./utils";

export type MembershipInstallment = {
  number: number;
  amountCents: number;
  dueDate: string;
  paidOn: string;
  paymentId: string;
  method: string;
  receiptNo: string;
};

export type InstallmentStatus = "da_pagare" | "pagata" | "scaduta";

export type InstallmentView = MembershipInstallment & {
  status: InstallmentStatus;
  statusLabel: string;
  isPaid: boolean;
};

export type MembershipInstallmentsSummary = {
  hasPlan: boolean;
  totalCents: number;
  paidCents: number;
  remainingCents: number;
  totalCount: number;
  paidCount: number;
  unpaidCount: number;
  overdueCount: number;
  nextDueDate: string;
  paymentStatus: "da_pagare" | "parziale" | "pagato";
  installments: InstallmentView[];
};

export type InstallmentPlanInput = {
  totalCents?: number;
  count?: number;
  firstDueDate?: string;
};

export type InstallmentPlanResult =
  | { ok: true; installments: MembershipInstallment[]; totalCents: number; count: number }
  | { ok: false; error: string };

export type MarkInstallmentPaidPatch = {
  paidOn?: string;
  paymentId?: string;
  method?: string;
  receiptNo?: string;
};

function cleanYmd(value: any): string {
  const raw = String(value ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return "";
  const [y, m, d] = raw.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return "";
  return raw;
}

function addMonthsYmd(ymd: string, months: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  const year = Math.floor(total / 12);
  const month = ((total % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(d, lastDay);
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Normalizza le rate salvate sul tesseramento (numeri, importi e date validi), ordinate per numero. */
export function normalizeInstallments(raw: any): MembershipInstallment[] {
  const list = Array.isArray(raw) ? raw : [];
  return list
    .filter(Boolean)
    .map((item, index) => {
      const parsedNumber = Math.trunc(Number(item?.number ?? item?.rata ?? index + 1));
      return {
        number: Number.isFinite(parsedNumber) && parsedNumber > 0 ? parsedNumber : index + 1,
        amountCents: Math.max(0, Math.round(Number(item?.amountCents ?? item?.amount_cents ?? 0) || 0)),
        dueDate: cleanYmd(item?.dueDate ?? item?.due_date),
        paidOn: cleanYmd(item?.paidOn ?? item?.paid_on),
        paymentId: String(item?.paymentId ?? item?.payment_id ?? "").trim(),
        method: String(item?.method || "").trim(),
        receiptNo: String(item?.receiptNo ?? item?.receipt_no ?? "").trim(),
      };
    })
    .sort((a, b) => a.number - b.number || a.dueDate.localeCompare(b.dueDate));
}

/** Rate salvate sul tesseramento, normalizzate e ordinate per numero. */
export function membershipInstallments(membership: any): MembershipInstallment[] {
  return normalizeInstallments(membership?.installments);
}

/** Stato di una rata: pagata, scaduta (data passata e non pagata) oppure da pagare. */
export function installmentStatus(installment: any, today = todayInRome()): InstallmentStatus {
  const row = normalizeInstallments([installment])[0];
  if (!row) return "da_pagare";
  if (row.paidOn || row.paymentId) return "pagata";
  if (row.dueDate && row.dueDate < String(today || todayInRome())) return "scaduta";
  return "da_pagare";
}

/** Etichetta leggibile dello stato di una rata. */
export function installmentStatusLabel(status: InstallmentStatus | any): string {
  switch (status) {
    case "pagata":
      return "Pagata";
    case "scaduta":
      return "Scaduta";
    default:
      return "Da pagare";
  }
}

/** Riepilogo delle rate di un tesseramento: viste con stato, importi pagati, saldo residuo e prossima scadenza. */
export function summarizeMembershipInstallments(
  membership: any,
  today = todayInRome(),
): MembershipInstallmentsSummary {
  const rows = normalizeInstallments(membership?.installments);
  const day = String(today || todayInRome());
  const installments: InstallmentView[] = rows.map((row) => {
    const status = installmentStatus(row, day);
    return { ...row, status, statusLabel: installmentStatusLabel(status), isPaid: status === "pagata" };
  });
  const totalCents = installments.reduce((sum, row) => sum + row.amountCents, 0);
  const paidCents = installments.filter((row) => row.isPaid).reduce((sum, row) => sum + row.amountCents, 0);
  const paidCount = installments.filter((row) => row.isPaid).length;
  const unpaid = installments.filter((row) => !row.isPaid);
  const overdueCount = unpaid.filter((row) => row.status === "scaduta").length;
  const nextDueDate = unpaid
    .filter((row) => row.dueDate)
    .map((row) => row.dueDate)
    .sort()[0] || "";
  const paymentStatus: MembershipInstallmentsSummary["paymentStatus"] = !installments.length
    ? "da_pagare"
    : paidCount === installments.length
      ? "pagato"
      : paidCount > 0
        ? "parziale"
        : "da_pagare";
  return {
    hasPlan: installments.length > 0,
    totalCents,
    paidCents,
    remainingCents: Math.max(0, totalCents - paidCents),
    totalCount: installments.length,
    paidCount,
    unpaidCount: unpaid.length,
    overdueCount,
    nextDueDate,
    paymentStatus,
    installments,
  };
}

/** Stato del pagamento effettivo: dalle rate se c'è un piano, altrimenti quello salvato sul tesseramento. */
export function effectiveMembershipPaymentStatus(membership: any, today = todayInRome()): string {
  const raw = String(membership?.paymentStatus || "da_pagare").trim().toLowerCase() || "da_pagare";
  const summary = summarizeMembershipInstallments(membership, today);
  if (!summary.hasPlan) return raw;
  return summary.paymentStatus;
}

/** Vero se il tesseramento ha ancora qualcosa da incassare (rate non pagate o quota non pagata/esente). */
export function membershipHasUnpaidBalance(membership: any, today = todayInRome()): boolean {
  const summary = summarizeMembershipInstallments(membership, today);
  if (summary.hasPlan) return summary.remainingCents > 0;
  const raw = String(membership?.paymentStatus || "da_pagare").trim().toLowerCase() || "da_pagare";
  return raw !== "pagato" && raw !== "esente";
}

/** Causale del pagamento di una rata: «Quota <stagione> – rata <n>». */
export function installmentPaymentReason(seasonYear: any, number: any): string {
  const season = String(seasonYear ?? "").trim() || "—";
  const n = Math.max(1, Math.trunc(Number(number) || 1));
  return `Quota ${season} – rata ${n}`;
}

/** Compone il piano rate mensili a partire dalla quota: l'ultima rata assorbe l'arrotondamento. */
export function buildInstallmentPlan(input: InstallmentPlanInput = {}): InstallmentPlanResult {
  const totalCents = Math.round(Number(input?.totalCents) || 0);
  const count = Math.trunc(Number(input?.count) || 0);
  if (totalCents <= 0) return { ok: false, error: "La quota del tesseramento è a zero: non ci sono rate da dividere." };
  if (!Number.isFinite(count) || count < 2) return { ok: false, error: "Scegli almeno 2 rate." };
  if (count > 12) return { ok: false, error: "Puoi dividere la quota in al massimo 12 rate." };
  if (totalCents < count) return { ok: false, error: "La quota è troppo bassa per il numero di rate scelto." };
  const firstDueDate = cleanYmd(input?.firstDueDate);
  if (!firstDueDate) return { ok: false, error: "Indica una prima scadenza valida." };
  const base = Math.floor(totalCents / count);
  const installments: MembershipInstallment[] = [];
  for (let index = 0; index < count; index++) {
    const isLast = index === count - 1;
    installments.push({
      number: index + 1,
      amountCents: isLast ? totalCents - base * (count - 1) : base,
      dueDate: addMonthsYmd(firstDueDate, index),
      paidOn: "",
      paymentId: "",
      method: "",
      receiptNo: "",
    });
  }
  return { ok: true, installments, totalCents, count };
}

/** Segna una rata come pagata, collegandola al pagamento registrato in payments. */
export function markInstallmentPaid(
  installments: any,
  number: any,
  patch: MarkInstallmentPaidPatch = {},
): MembershipInstallment[] {
  const target = Math.max(1, Math.trunc(Number(number) || 1));
  const paidOn = cleanYmd(patch.paidOn) || todayInRome();
  return normalizeInstallments(installments).map((row) =>
    row.number === target
      ? {
          ...row,
          paidOn,
          paymentId: String(patch.paymentId || "").trim(),
          method: String(patch.method || "").trim(),
          receiptNo: String(patch.receiptNo || "").trim(),
        }
      : row,
  );
}
