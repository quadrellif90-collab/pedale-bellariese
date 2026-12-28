/**
 * Nuclei familiari dei soci minorenni: funzioni pure che raggruppano i minori
 * che condividono un tutore (stesso codice fiscale o stessa email, oppure
 * stessi tutori nell'elenco guardians) e calcolano il riepilogo delle quote
 * della stagione selezionata (dovuto, pagato, saldo). Nessun accesso a Firestore.
 */

import { minorGuardians, type Guardian } from "./guardians";
import { summarizeMembershipInstallments } from "./membership-installments";
import { sumTargetPayments } from "./payment-balance";
import { isValidSeasonYear, membershipSeasonYear } from "./seasons";
import { fullName, normalizeEmail, normalizeFiscalCode, todayInRome } from "./utils";

export type FamilyGuardian = {
  id: string;
  name: string;
  relation: string;
  email: string;
  phone: string;
  fiscalCode: string;
  primary: boolean;
};

export type FamilyMemberSummary = {
  memberId: string;
  name: string;
  fiscalCode: string;
  birthDate: string;
  hasMembership: boolean;
  dueCents: number;
  paidCents: number;
  balanceCents: number;
};

export type FamilyHousehold = {
  id: string;
  guardians: FamilyGuardian[];
  members: FamilyMemberSummary[];
  dueCents: number;
  paidCents: number;
  balanceCents: number;
};

export type FamilyHouseholdsInput = {
  members?: any[];
  memberships?: any[];
  payments?: any[];
  seasonYear?: any;
  today?: string;
};

type QuoteSummary = {
  hasMembership: boolean;
  dueCents: number;
  paidCents: number;
  balanceCents: number;
};

type MinorEntry = {
  member: any;
  memberId: string;
  guardians: Guardian[];
};

function cleanText(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function createUnionFind(size: number) {
  const parent = Array.from({ length: size }, (_, index) => index);
  const find = (value: number): number => {
    let root = value;
    while (parent[root] !== root) root = parent[root];
    let current = value;
    while (parent[current] !== current) {
      const next = parent[current];
      parent[current] = root;
      current = next;
    }
    return root;
  };
  const union = (a: number, b: number) => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent[rootB] = rootA;
  };
  return { find, union };
}

/**
 * Chiavi con cui riconoscere lo stesso tutore tra soci diversi: codice fiscale
 * e/o email normalizzati; se mancano, nome e telefono del tutore.
 */
export function guardianMatchKeys(guardian: Guardian | any): string[] {
  if (!guardian) return [];
  const keys: string[] = [];
  const fiscalCode = normalizeFiscalCode(guardian.fiscalCode ?? guardian.fiscal_code ?? "");
  if (fiscalCode) keys.push(`cf:${fiscalCode}`);
  const email = normalizeEmail(guardian.email ?? guardian.mail ?? "");
  if (email) keys.push(`email:${email}`);
  if (!keys.length) {
    const name = cleanText(guardian.name ?? guardian.nome).toLocaleLowerCase("it");
    const phone = cleanText(guardian.phone ?? guardian.telefono).replace(/[\s.\-]+/g, "");
    if (name) keys.push(`name:${name}`);
    if (phone) keys.push(`phone:${phone}`);
  }
  return keys;
}

function memberQuoteSummary(
  memberId: string,
  seasonYear: number,
  memberships: any[],
  payments: any[],
  today: string,
): QuoteSummary {
  const rows =
    seasonYear > 0
      ? memberships.filter(
          (membership) =>
            membership &&
            cleanText(membership.memberId ?? membership.member_id) === memberId &&
            membershipSeasonYear(membership) === seasonYear,
        )
      : [];
  let dueCents = 0;
  let paidCents = 0;
  for (const membership of rows) {
    const plan = summarizeMembershipInstallments(membership, today);
    if (plan.hasPlan) {
      dueCents += plan.totalCents;
      paidCents += plan.paidCents;
      continue;
    }
    const rawStatus =
      String(membership.paymentStatus ?? membership.payment_status ?? "da_pagare").trim().toLowerCase() || "da_pagare";
    if (rawStatus === "esente") continue;
    const fee = Math.max(0, Math.round(Number(membership.feeCents ?? membership.fee_cents ?? 0) || 0));
    dueCents += fee;
    let paid = Math.min(
      fee,
      Math.max(0, sumTargetPayments(payments, "membership", cleanText(membership.id))),
    );
    if (rawStatus === "pagato" && paid < fee) paid = fee;
    paidCents += paid;
  }
  return {
    hasMembership: rows.length > 0,
    dueCents,
    paidCents,
    balanceCents: Math.max(0, dueCents - paidCents),
  };
}

function mergeHouseholdGuardians(entries: MinorEntry[]): FamilyGuardian[] {
  const nodes: Array<{ guardian: Guardian; keys: string[] }> = [];
  for (const entry of entries) {
    for (const guardian of entry.guardians) {
      nodes.push({ guardian, keys: guardianMatchKeys(guardian) });
    }
  }
  if (!nodes.length) return [];
  const uf = createUnionFind(nodes.length);
  const owners = new Map<string, number>();
  nodes.forEach((node, index) => {
    for (const key of node.keys) {
      const owner = owners.get(key);
      if (owner === undefined) owners.set(key, index);
      else uf.union(owner, index);
    }
  });
  const merged = new Map<number, FamilyGuardian>();
  nodes.forEach((node, index) => {
    const root = uf.find(index);
    const guardian = node.guardian;
    const existing = merged.get(root);
    if (!existing) {
      merged.set(root, {
        id: node.keys[0] || `guardian-${index + 1}`,
        name: cleanText(guardian.name),
        relation: cleanText(guardian.relation),
        email: normalizeEmail(guardian.email),
        phone: cleanText(guardian.phone),
        fiscalCode: normalizeFiscalCode(guardian.fiscalCode),
        primary: Boolean(guardian.primary),
      });
      return;
    }
    if (!existing.name && guardian.name) existing.name = cleanText(guardian.name);
    if (!existing.relation && guardian.relation) existing.relation = cleanText(guardian.relation);
    if (!existing.email && guardian.email) existing.email = normalizeEmail(guardian.email);
    if (!existing.phone && guardian.phone) existing.phone = cleanText(guardian.phone);
    if (!existing.fiscalCode && guardian.fiscalCode) existing.fiscalCode = normalizeFiscalCode(guardian.fiscalCode);
    existing.primary = existing.primary || Boolean(guardian.primary);
  });
  return [...merged.values()].sort(
    (a, b) =>
      Number(b.primary) - Number(a.primary) ||
      a.name.localeCompare(b.name, "it", { sensitivity: "base" }),
  );
}

/**
 * Nuclei familiari dei soci minorenni con tutori, ordinati per tutore/name,
 * con i minori collegati e il riepilogo dovuto/pagato/saldo della stagione.
 */
export function buildFamilyHouseholds(input: FamilyHouseholdsInput = {}): FamilyHousehold[] {
  const today = String(input.today || todayInRome());
  const seasonYear = isValidSeasonYear(input.seasonYear) ? Math.trunc(Number(input.seasonYear)) : 0;
  const memberships = Array.isArray(input.memberships) ? input.memberships : [];
  const payments = Array.isArray(input.payments) ? input.payments : [];
  const entries: MinorEntry[] = [];
  for (const member of Array.isArray(input.members) ? input.members : []) {
    if (!member) continue;
    const memberId = cleanText(member.id);
    if (!memberId) continue;
    const guardians = minorGuardians(member, today);
    if (!guardians.length) continue;
    entries.push({ member, memberId, guardians });
  }
  const uf = createUnionFind(entries.length);
  const owners = new Map<string, number>();
  entries.forEach((entry, index) => {
    for (const guardian of entry.guardians) {
      for (const key of guardianMatchKeys(guardian)) {
        const owner = owners.get(key);
        if (owner === undefined) owners.set(key, index);
        else uf.union(owner, index);
      }
    }
  });
  const grouped = new Map<number, MinorEntry[]>();
  entries.forEach((entry, index) => {
    const root = uf.find(index);
    const bucket = grouped.get(root);
    if (bucket) bucket.push(entry);
    else grouped.set(root, [entry]);
  });
  const households: FamilyHousehold[] = [];
  for (const groupedEntries of grouped.values()) {
    const guardians = mergeHouseholdGuardians(groupedEntries);
    const members: FamilyMemberSummary[] = groupedEntries
      .map((entry) => ({
        memberId: entry.memberId,
        name: fullName(entry.member),
        fiscalCode: normalizeFiscalCode(entry.member.fiscalCode ?? entry.member.fiscal_code ?? ""),
        birthDate: String(entry.member.birthDate ?? entry.member.birth_date ?? "").slice(0, 10),
        ...memberQuoteSummary(entry.memberId, seasonYear, memberships, payments, today),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "it", { sensitivity: "base" }));
    if (!members.length) continue;
    const dueCents = members.reduce((sum, row) => sum + row.dueCents, 0);
    const paidCents = members.reduce((sum, row) => sum + row.paidCents, 0);
    const balanceCents = members.reduce((sum, row) => sum + row.balanceCents, 0);
    const memberIds = members.map((row) => row.memberId).sort();
    households.push({
      id: memberIds[0] || `family-${households.length + 1}`,
      guardians,
      members,
      dueCents,
      paidCents,
      balanceCents,
    });
  }
  return households.sort((a, b) => {
    const aName = a.guardians[0]?.name || a.members[0]?.name || "";
    const bName = b.guardians[0]?.name || b.members[0]?.name || "";
    return (
      aName.localeCompare(bName, "it", { sensitivity: "base" }) ||
      (a.members[0]?.name || "").localeCompare(b.members[0]?.name || "", "it", { sensitivity: "base" })
    );
  });
}
