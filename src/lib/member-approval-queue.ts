export type MemberQueueKind = "iscrizione" | "collegamento" | "cambio-email";
export type MemberQueueFilter = "" | "da-approvare" | MemberQueueKind | "attivazione";

export type MemberQueueMember = {
  status?: string;
  source?: string;
  enrollmentRequestNumber?: string;
  linkSuggestedMemberId?: string;
  linkRequestStatus?: string;
  emailChangeRequest?: { status?: string } | null;
  wizardCompletedAt?: string;
  contactOnly?: boolean;
  inviteDisabled?: boolean;
};

/**
 * Una scheda importata/caricata dallo staff con stato in_attesa non è una
 * richiesta di iscrizione: è solo in attesa di attivazione/invito. Nella coda
 * di approvazione entrano soltanto azioni reali da decidere.
 */
export function memberQueueKinds(member: MemberQueueMember): MemberQueueKind[] {
  const kinds: MemberQueueKind[] = [];
  if (
    member.status === "in_attesa" &&
    (member.source === "modulo-iscrizione" || Boolean(member.enrollmentRequestNumber))
  ) {
    kinds.push("iscrizione");
  }
  if (
    member.linkSuggestedMemberId &&
    ["in_attesa_admin", "pronta_admin"].includes(member.linkRequestStatus || "")
  ) {
    kinds.push("collegamento");
  }
  if (member.emailChangeRequest?.status === "in_attesa_admin") {
    kinds.push("cambio-email");
  }
  return kinds;
}

export function isMemberAwaitingActivation(member: MemberQueueMember): boolean {
  return (
    member.status === "in_attesa" &&
    memberQueueKinds(member).length === 0 &&
    !member.wizardCompletedAt &&
    !member.contactOnly &&
    !member.inviteDisabled
  );
}

export function matchesMemberQueueFilter(
  member: MemberQueueMember,
  filter: string,
): boolean {
  if (!filter) return true;
  if (filter === "da-approvare") return memberQueueKinds(member).length > 0;
  if (filter === "attivazione") return isMemberAwaitingActivation(member);
  return memberQueueKinds(member).includes(filter as MemberQueueKind);
}

export function memberQueueCounts(members: MemberQueueMember[]) {
  const counts = {
    daApprovare: 0,
    iscrizione: 0,
    collegamento: 0,
    cambioEmail: 0,
    attivazione: 0,
  };
  for (const member of members) {
    const kinds = memberQueueKinds(member);
    if (kinds.length) counts.daApprovare += 1;
    if (kinds.includes("iscrizione")) counts.iscrizione += 1;
    if (kinds.includes("collegamento")) counts.collegamento += 1;
    if (kinds.includes("cambio-email")) counts.cambioEmail += 1;
    if (isMemberAwaitingActivation(member)) counts.attivazione += 1;
  }
  return counts;
}

export const MEMBER_QUEUE_LABELS: Record<MemberQueueKind, string> = {
  iscrizione: "Richiesta di iscrizione",
  collegamento: "Collegamento account",
  "cambio-email": "Cambio email invito",
};
