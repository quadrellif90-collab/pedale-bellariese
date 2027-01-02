import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { ActionsMenu } from "@/components/client/ActionsMenu";
import { GuardiansEditor } from "@/components/client/GuardiansEditor";
import { PaymentLinkBox } from "@/components/PaymentLinkBox";
import { hasPermission, requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, getDoc, listAllDocs, listDocs, where } from "@/lib/data";
import {
  certificateStatus,
  membershipStatusLabel,
  orderStatusLabel,
  orderStatusTone,
  paymentStatusLabel,
} from "@/lib/domain";
import {
  adminAddMembershipAction,
  adminAnonymizeMemberAction,
  adminRecordPaymentAction,
  adminRenewMembershipAction,
  adminSaveMemberAction,
  adminSetMemberStatusAction,
  adminUploadCertificateAction,
  adminUploadDocumentAction,
  recordMembershipInstallmentAction,
  saveMembershipInstallmentsAction,
  sendMembershipReminderAction,
} from "@/app/actions";
import { euro, formatDate, formatDateTime, fullName, randomToken, todayInRome } from "@/lib/utils";
import { exportUrl } from "@/lib/exports";
import { buildMembershipRenewal } from "@/lib/membership-renewal";
import {
  effectiveMembershipPaymentStatus,
  membershipHasUnpaidBalance,
  summarizeMembershipInstallments,
} from "@/lib/membership-installments";
import { resolveStripePaymentTarget } from "@/lib/stripe";
import { remainingCentsForTarget } from "@/lib/payment-balance";
import { loadStripePaymentState, stripePaymentLinkFor } from "@/lib/stripe-server";
import { membershipTypesForSeason } from "@/lib/seasons";
import { getSeasonSettings } from "@/lib/seasons-server";
import { isMinorMember, memberGuardians } from "@/lib/guardians";
import { staffVisibleSocialFollows } from "@/lib/social-follow";
import { identityVerificationSummary } from "@/lib/identity-validation";

export const dynamic = "force-dynamic";

export default async function MemberDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const session = await requireStaffPage("members.read");
  const member = await getDoc(COLLECTIONS.members, id).catch(() => null);
  if (!member) notFound();
  const canVerifyEarly = hasPermission(session, "certificates.verify");
  const canDocumentsEarly = hasPermission(session, "members.write") || hasPermission(session, "myacsi.manage");
  const canMembershipEarly = hasPermission(session, "memberships.manage") || hasPermission(session, "myacsi.manage");
  const canPaymentsEarly = hasPermission(session, "payments.manage") || hasPermission(session, "finance.manage");
  const canOrdersEarly = hasPermission(session, "clothing.manage");
  const [certs, docs, memberships, payments, orders, types, stripeState, seasonSettings] = await Promise.all([
    canVerifyEarly ? listAllDocs(COLLECTIONS.medicalCertificates, [where("memberId", "==", id)], null, 500).catch(() => []) : Promise.resolve([]),
    canDocumentsEarly ? listAllDocs(COLLECTIONS.memberDocuments, [where("memberId", "==", id)], null, 500).catch(() => []) : Promise.resolve([]),
    canMembershipEarly ? listAllDocs(COLLECTIONS.memberships, [where("memberId", "==", id)], null, 500).catch(() => []) : Promise.resolve([]),
    canPaymentsEarly ? listAllDocs(COLLECTIONS.payments, [where("memberId", "==", id)], null, 500).catch(() => []) : Promise.resolve([]),
    canOrdersEarly ? listDocs(COLLECTIONS.clothingOrders, [where("memberId", "==", id)], null, 100).catch(() => []) : Promise.resolve([]),
    listAllDocs(COLLECTIONS.membershipTypes, [], null, 100).catch(() => []),
    loadStripePaymentState(),
    getSeasonSettings(),
  ]);
  certs.sort((a, b) => String(b.uploadedAt || "").localeCompare(String(a.uploadedAt || "")));
  memberships.sort((a, b) => Number(b.seasonYear || 0) - Number(a.seasonYear || 0));
  payments.sort((a, b) => String(b.paidOn || b.createdAt || "").localeCompare(String(a.paidOn || a.createdAt || "")));
  const canWrite = hasPermission(session, "members.write");
  const canVerify = hasPermission(session, "certificates.verify");
  const canMembership = hasPermission(session, "memberships.manage");
  const canPay = hasPermission(session, "payments.manage") || hasPermission(session, "finance.manage");
  const canDocuments = canDocumentsEarly;
  const canOrders = canOrdersEarly;
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const msg = typeof sp.msg === "string" ? sp.msg.slice(0, 240) : "";
  const year = seasonSettings.activeYear;
  const today = todayInRome();
  const guardians = memberGuardians(member);
  const minorMember = isMinorMember(member, today);
  const hasActiveSeasonMembership = memberships.some((ms) => Number(ms.seasonYear) === year);
  const renewal = buildMembershipRenewal({
    memberId: member.id,
    memberships,
    seasonYear: hasActiveSeasonMembership ? undefined : year,
    today,
  });
  const renewalSeason = renewal.status === "ok" ? renewal.seasonYear : 0;
  const seasonTypes = membershipTypesForSeason(types, year);
  const pendingMembership = memberships.find((m) => membershipHasUnpaidBalance(m, today));
  const visibleSocialFollows = staffVisibleSocialFollows(member.socialFollows);
  const verification = identityVerificationSummary(member);

  return (
    <div>
      <Link href="/gestione/soci" className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero">
        <Icon name="arrow" className="rotate-180" /> Elenco soci
      </Link>
      <PageHeader
        kicker="Scheda socio"
        title={fullName(member)}
        intro={`${member.email || "Nessuna email"}${member.fiscalCode ? ` · ${member.fiscalCode}` : ""}${member.joinedOn ? ` · socio dal ${formatDate(member.joinedOn)}` : ""}`}
        actions={
          <>
            <Badge tone={member.status === "attivo" ? "ok" : member.status === "in_attesa" ? "warn" : "neutral"}>{member.status || "—"}</Badge>
            {canWrite && member.status !== "attivo" ? (
              <form action={adminSetMemberStatusAction}>
                <input type="hidden" name="member_id" value={member.id} />
                <input type="hidden" name="status" value="attivo" />
                <SubmitButton variant="primary" className="btn-sm"><Icon name="check" /> Approva e attiva</SubmitButton>
              </form>
            ) : null}
            <Link href={`/gestione/soci/${member.id}/lettera`} className="btn-outline btn-sm">
              <Icon name="file" /> Lettera di benvenuto
            </Link>
            <Link href={`/gestione/soci/${member.id}/tessera`} className="btn-outline btn-sm">
              <Icon name="file" /> Tessera
            </Link>
            <ActionsMenu label="Esporta">
              <a href={exportUrl("socio", "csv", { id: member.id })} className="actions-menu-item"><Icon name="download" /> CSV</a>
              <a href={exportUrl("socio", "xlsx", { id: member.id })} className="actions-menu-item"><Icon name="download" /> XLSX</a>
            </ActionsMenu>
          </>
        }
      />
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {["sollecito", "rinnovo", "rate", "rata"].includes(ok) && msg ? (
        <Notice tone="ok" className="mb-6">{msg}</Notice>
      ) : ok ? (
        <Notice tone="ok" className="mb-6">Operazione completata ({ok}).</Notice>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-6">
          <section className="card">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="panel-title">Anagrafica</h2>
              {canWrite && member.status === "attivo" ? (
                <details className="relative">
                  <summary className="btn-ghost btn-sm cursor-pointer list-none">Cambia stato</summary>
                  <div className="absolute right-0 z-20 mt-2 w-64 rounded-2xl border border-nero/10 bg-cream p-3 shadow-xl">
                    {["in_attesa", "sospeso", "cessato", "attivo"].map((s) => (
                      <form key={s} action={adminSetMemberStatusAction} className="mb-1 last:mb-0">
                        <input type="hidden" name="member_id" value={member.id} />
                        <input type="hidden" name="status" value={s} />
                        <button type="submit" className="w-full rounded-lg px-3 py-2 text-left text-sm font-semibold hover:bg-nero/[0.06]">{s}</button>
                      </form>
                    ))}
                  </div>
                </details>
              ) : null}
            </div>
            <div className="mb-4 flex flex-wrap gap-2"><Badge tone={verification.emailVerified?"ok":"warn"}>Email {verification.emailVerified?"verificata":"da verificare"}</Badge><Badge tone={verification.phoneVerified?"ok":"warn"}>Cellulare {verification.phoneVerified?`confermato via ${verification.phoneChannel}`:"non confermato"}</Badge><Badge tone={verification.identityVerified?"ok":"neutral"}>Identità {verification.identityVerified?"verificata":"da verificare"}</Badge></div>
            <form action={adminSaveMemberAction} className="grid gap-4 sm:grid-cols-2">
              <input type="hidden" name="member_id" value={member.id} />
              <div>
                <label htmlFor="f-first-name" className="label">Nome</label>
                <input id="f-first-name" name="first_name" defaultValue={member.firstName || ""} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label htmlFor="f-last-name" className="label">Cognome</label>
                <input id="f-last-name" name="last_name" defaultValue={member.lastName || ""} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label htmlFor="f-email" className="label">Email</label>
                <input id="f-email" name="email" type="email" defaultValue={member.email || ""} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label htmlFor="f-phone" className="label">Telefono</label>
                <input id="f-phone" name="phone" defaultValue={member.phone || ""} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label htmlFor="f-fiscal-code" className="label">Codice fiscale</label>
                <input id="f-fiscal-code" name="fiscal_code" defaultValue={member.fiscalCode || ""} disabled={!canWrite} className="input uppercase" />
              </div>
              <div>
                <label htmlFor="f-birth-date" className="label">Data di nascita</label>
                <input id="f-birth-date" name="birth_date" type="date" defaultValue={member.birthDate || ""} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label htmlFor="f-gender" className="label">Genere</label>
                <select id="f-gender" name="gender" defaultValue={member.gender || ""} disabled={!canWrite} className="select">
                  <option value="">—</option>
                  <option value="M">Uomo</option>
                  <option value="F">Donna</option>
                  <option value="Altro">Altro</option>
                </select>
              </div>
              <div>
                <label htmlFor="f-status" className="label">Stato</label>
                <select id="f-status" name="status" defaultValue={member.status || "attivo"} disabled={!canWrite} className="select">
                  <option value="in_attesa">In attesa</option>
                  <option value="attivo">Attivo</option>
                  <option value="sospeso">Sospeso</option>
                  <option value="cessato">Cessato</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="f-address" className="label">Indirizzo</label>
                <input id="f-address" name="address" defaultValue={member.address || ""} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label htmlFor="f-city" className="label">Città </label>
                <input id="f-city" name="city" defaultValue={member.city || ""} disabled={!canWrite} className="input" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="f-province" className="label">Provincia</label>
                  <input id="f-province" name="province" defaultValue={member.province || ""} disabled={!canWrite} className="input uppercase" />
                </div>
                <div>
                  <label htmlFor="f-postal-code" className="label">CAP</label>
                  <input id="f-postal-code" name="postal_code" defaultValue={member.postalCode || ""} disabled={!canWrite} className="input" />
                </div>
              </div>
              <div>
                <label htmlFor="f-country" className="label">Nazione</label>
                <input id="f-country" name="country" defaultValue={member.country || "Italia"} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label htmlFor="f-jersey-size" className="label">Taglia</label>
                <input id="f-jersey-size" name="jersey_size" defaultValue={member.jerseySize || ""} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label htmlFor="f-joined-on" className="label">Iscritto dal</label>
                <input id="f-joined-on" name="joined_on" type="date" defaultValue={member.joinedOn || ""} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label htmlFor="f-tags" className="label">Tag</label>
                <input id="f-tags" name="tags" defaultValue={(member.tags || []).join(", ")} disabled={!canWrite} className="input" placeholder="Es. under23, agonista" />
              </div>
              <div className="sm:col-span-2">
                <div className="label">Tutori (per i soci minorenni)</div>
                <GuardiansEditor
                  initial={guardians}
                  disabled={!canWrite}
                  required={minorMember}
                  minRows={minorMember ? 1 : 0}
                  idPrefix="admin-guardians"
                />
              </div>
              <div>
                <label htmlFor="f-emergency-name" className="label">Contatto emergenza</label>
                <input id="f-emergency-name" name="emergency_name" defaultValue={member.emergencyName || ""} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label htmlFor="f-emergency-phone" className="label">Telefono emergenza</label>
                <input id="f-emergency-phone" name="emergency_phone" defaultValue={member.emergencyPhone || ""} disabled={!canWrite} className="input" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="f-notes" className="label">Note interne</label>
                <textarea id="f-notes" name="notes" defaultValue={member.notes || ""} disabled={!canWrite} className="textarea" />
              </div>
              {canWrite ? (
                <div className="sm:col-span-2">
                  <SubmitButton variant="primary">Salva scheda <Icon name="check" /></SubmitButton>
                </div>
              ) : null}
            </form>
          </section>

          {visibleSocialFollows.length ? (
            <section className="card">
              <h2 className="panel-title mb-2">Profili social condivisi dal socio</h2>
              <p className="mb-4 text-xs leading-relaxed text-nero/65">Visibili solo allo staff autorizzato perché il socio ha dato consenso. I profili privati non vengono mostrati.</p>
              <div className="space-y-2">
                {visibleSocialFollows.map((social) => (
                  <div key={social.platform} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-nero/10 bg-paper/60 px-4 py-3">
                    <div>
                      <div className="text-sm font-semibold">{social.label} · segue il club</div>
                      <div className="text-xs text-nero/65">{social.profileHandle || "Profilo non indicato"}</div>
                    </div>
                    {social.profileUrl ? <a href={social.profileUrl} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm">Apri profilo <Icon name="external" /></a> : null}
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {canVerify ? <section className="card">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="panel-title">Certificati medici</h2>
              <Link href="/gestione/certificati" className="text-xs font-bold uppercase tracking-[0.1em] text-nero/65 hover:text-nero">Coda verifica</Link>
            </div>
            {certs.length ? (
              <div className="space-y-2.5">
                {certs.map((c) => {
                  const st = certificateStatus(c);
                  return (
                    <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-nero/10 bg-paper/60 px-4 py-3">
                      <div>
                        <div className="text-sm font-semibold capitalize">{c.certType || "certificato"} · scadenza {formatDate(c.expiresOn)}</div>
                        <div className="text-xs text-nero/65">Caricato {formatDate(c.uploadedAt)}{c.fileName ? ` · ${c.fileName}` : ""}</div>
                        {c.rejectionReason ? <div className="mt-1 text-xs font-semibold text-cyano-dark">{c.rejectionReason}</div> : null}
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone={st.tone}>{st.label}</Badge>
                        {c.fileId ? <a href={`/api/documenti?tipo=certificato&id=${c.id}`} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm"><Icon name="external" /> File</a> : null}
                        {c.reviewStatus === "in_attesa" && canVerify ? <Link href="/gestione/certificati" className="btn-dark btn-sm">Verifica</Link> : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-nero/65">Nessun certificato caricato.</p>
            )}
            {canVerify ? (
              <form action={adminUploadCertificateAction} className="mt-5 grid gap-3 border-t border-nero/10 pt-5 sm:grid-cols-2">
                <input type="hidden" name="member_id" value={member.id} />
                <input type="hidden" name="back" value={`/gestione/soci/${member.id}`} />
                <div>
                  <label htmlFor="f-cert-type" className="label">Tipo</label>
                  <select id="f-cert-type" name="cert_type" className="select">
                    <option value="agonistico">Agonistico</option>
                    <option value="non_agonistico">Non agonistico</option>
                    <option value="altro">Altro</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="f-expires-on" className="label">Scadenza *</label>
                  <input id="f-expires-on" name="expires_on" type="date" required className="input" />
                </div>
                <div>
                  <label htmlFor="f-issued-on" className="label">Emissione</label>
                  <input id="f-issued-on" name="issued_on" type="date" className="input" />
                </div>
                <div>
                  <label htmlFor="f-doctor-name" className="label">Medico</label>
                  <input id="f-doctor-name" name="doctor_name" className="input" />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="f-file" className="label">File</label>
                  <input id="f-file" name="file" type="file" required accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*" className="input py-2" />
                </div>
                <div className="sm:col-span-2">
                  <SubmitButton variant="dark" className="btn-sm"><Icon name="upload" /> Carica certificato per il socio</SubmitButton>
                </div>
              </form>
            ) : null}
          </section> : null}

          {canDocuments ? <section className="card">
            <h2 className="panel-title mb-4">Altri documenti</h2>
            {docs.length ? (
              <div className="space-y-2">
                {docs.map((d) => (
                  <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-nero/10 bg-paper/60 px-4 py-3">
                    <div>
                      <div className="text-sm font-semibold">{d.title || d.fileName}</div>
                      <div className="text-xs text-nero/65">{d.docType || "documento"}{d.expiresOn ? ` · ${formatDate(d.expiresOn)}` : ""} · caricato {formatDate(d.uploadedAt)}</div>
                    </div>
                    {d.fileId ? <a href={`/api/documenti?tipo=documento&id=${d.id}`} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm">Apri <Icon name="external" /></a> : null}
                  </div>
                ))}
              </div>
            ) : (
              <p className="mb-3 text-sm text-nero/65">Nessun documento aggiuntivo.</p>
            )}
            {canWrite ? (
              <form action={adminUploadDocumentAction} className="mt-5 grid gap-3 border-t border-nero/10 pt-5 sm:grid-cols-2">
                <input type="hidden" name="member_id" value={member.id} />
                <input type="hidden" name="back" value={`/gestione/soci/${member.id}`} />
                <div>
                  <label htmlFor="f-doc-type" className="label">Tipo</label>
                  <select id="f-doc-type" name="doc_type" className="select">
                    <option value="identita">Documento di identità </option>
                    <option value="modulistica">Modulistica firmata</option>
                    <option value="liberatoria">Liberatoria</option>
                    <option value="documento">Altro</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="f-title" className="label">Titolo</label>
                  <input id="f-title" name="title" className="input" />
                </div>
                <div>
                  <label htmlFor="f-expires-on-2" className="label">Scadenza</label>
                  <input id="f-expires-on-2" name="expires_on" type="date" className="input" />
                </div>
                <div>
                  <label htmlFor="f-file-2" className="label">File</label>
                  <input id="f-file-2" name="file" type="file" required accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,application/pdf,image/*" className="input py-2" />
                </div>
                <div className="sm:col-span-2">
                  <SubmitButton variant="dark" className="btn-sm"><Icon name="upload" /> Carica documento</SubmitButton>
                </div>
              </form>
            ) : null}
          </section> : null}
        </div>

        <div className="space-y-6">
          <section className="card">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="panel-title">Nucleo familiare</h2>
              <Badge tone={minorMember ? "warn" : "neutral"}>{minorMember ? "Minorenne" : "Maggiorenne"}</Badge>
            </div>
            {guardians.length ? (
              <div className="space-y-2.5">
                {guardians.map((guardian) => (
                  <div key={guardian.id} className="rounded-xl border border-nero/10 bg-paper/60 px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-semibold">{guardian.name || "Tutore"}</div>
                      <div className="flex flex-wrap gap-1.5">
                        {guardian.primary ? <Badge tone="info">Tutore principale</Badge> : null}
                        {guardian.relation ? <Badge tone="neutral">{guardian.relation}</Badge> : null}
                      </div>
                    </div>
                    <div className="mt-1 space-y-0.5 text-xs text-nero/65">
                      {guardian.email ? <div>Email: {guardian.email}</div> : null}
                      {guardian.phone ? <div>Telefono: {guardian.phone}</div> : null}
                      {guardian.fiscalCode ? <div>Codice fiscale: {guardian.fiscalCode}</div> : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-nero/65">
                {minorMember
                  ? "Nessun tutore registrato: aggiungilo dalla scheda anagrafica."
                  : "Nessun tutore registrato per un socio maggiorenne."}
              </p>
            )}
          </section>

          {canMembership ? <section className="card">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="panel-title">Tesseramenti</h2>
              <div className="flex flex-wrap items-center gap-2">
                {canMembership && renewalSeason ? (
                  <form action={adminRenewMembershipAction}>
                    <input type="hidden" name="member_id" value={member.id} />
                    <input type="hidden" name="season_year" value={renewalSeason} />
                    <SubmitButton variant="outline" className="btn-sm"><Icon name="calendar" /> Rinnova per {renewalSeason}</SubmitButton>
                  </form>
                ) : null}
                <Badge tone="neutral">{memberships.length}</Badge>
              </div>
            </div>
            {memberships.length ? (
              <div className="space-y-2.5">
                {memberships.map((ms) => {
                  const plan = summarizeMembershipInstallments(ms, today);
                  const paymentStatus = effectiveMembershipPaymentStatus(ms, today);
                  const unpaid = paymentStatus !== "pagato" && paymentStatus !== "esente";
                  const payable = unpaid && stripeState.availability.ready
                    ? resolveStripePaymentTarget({ targetType: "membership", targetId: ms.id, membership: ms, member, today })
                    : null;
                  const paymentLink = payable?.ok ? stripePaymentLinkFor(stripeState, "membership", ms.id) : "";
                  return (
                    <div key={ms.id} className="rounded-xl border border-nero/10 bg-paper/60 px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold">{ms.seasonYear} · {ms.membershipTypeName || "Tesseramento"}</div>
                          <div className="text-xs text-nero/65">{formatDate(ms.validFrom)} → {formatDate(ms.validUntil)}{ms.federation ? ` · ${ms.federation}` : ""}{ms.cardNumber ? ` · ${ms.cardNumber}` : ""}</div>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <Badge tone={ms.status === "attiva" ? "ok" : "neutral"}>{membershipStatusLabel(ms.status)}</Badge>
                          <Badge tone={paymentStatus === "pagato" || paymentStatus === "esente" ? "ok" : paymentStatus === "parziale" ? "info" : "warn"}>{paymentStatusLabel(paymentStatus)}</Badge>
                        </div>
                      </div>
                      <div className="mt-1 text-xs font-semibold text-nero/60">{euro(ms.feeCents)}</div>
                      {plan.hasPlan ? (
                        <div className="mt-3 rounded-xl border border-nero/10 bg-white/70 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-bold uppercase tracking-[0.08em] text-nero/70">Piano rate</span>
                            <span className="font-semibold text-nero/65">
                              {plan.paidCount}/{plan.totalCount} pagate{plan.overdueCount ? ` · ${plan.overdueCount} scadute` : ""} · Saldo {euro(plan.remainingCents)}
                            </span>
                          </div>
                          <div className="mt-2 space-y-1.5">
                            {plan.installments.map((row) => (
                              <div key={row.number} className="rounded-lg border border-nero/10 bg-paper/60 px-3 py-2">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <span className="font-semibold">
                                    Rata {row.number} · scadenza {row.dueDate ? formatDate(row.dueDate) : "—"} · {euro(row.amountCents)}
                                  </span>
                                  <Badge tone={row.status === "pagata" ? "ok" : row.status === "scaduta" ? "danger" : "warn"}>{row.statusLabel}</Badge>
                                </div>
                                {row.isPaid ? (
                                  <div className="mt-1 text-[11px] text-nero/60">
                                    Pagata{row.paidOn ? ` il ${formatDate(row.paidOn)}` : ""}{row.method ? ` · ${row.method}` : ""}{row.receiptNo ? ` · ricevuta ${row.receiptNo}` : ""}
                                  </div>
                                ) : canPay ? (
                                  <details className="mt-2">
                                    <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-nero">Registra incasso rata {row.number}</summary>
                                    <form action={recordMembershipInstallmentAction} className="mt-2 grid gap-2 sm:grid-cols-2">
                                      <input type="hidden" name="member_id" value={member.id} />
                                      <input type="hidden" name="membership_id" value={ms.id} />
                                      <input type="hidden" name="installment_number" value={row.number} />
                                      <input type="hidden" name="back" value={`/gestione/soci/${member.id}`} />
                                      <div>
                                        <label htmlFor={`rata-${ms.id}-${row.number}-method`} className="label">Metodo</label>
                                        <select id={`rata-${ms.id}-${row.number}-method`} name="method" className="select">
                                          <option value="bonifico">Bonifico</option>
                                          <option value="contanti">Contanti</option>
                                          <option value="pos">POS</option>
                                          <option value="altro">Altro</option>
                                        </select>
                                      </div>
                                      <div>
                                        <label htmlFor={`rata-${ms.id}-${row.number}-date`} className="label">Data</label>
                                        <input id={`rata-${ms.id}-${row.number}-date`} name="paid_on" type="date" defaultValue={today} className="input" />
                                      </div>
                                      <div>
                                        <label htmlFor={`rata-${ms.id}-${row.number}-receipt`} className="label">Ricevuta</label>
                                        <input id={`rata-${ms.id}-${row.number}-receipt`} name="receipt_no" className="input" />
                                      </div>
                                      <div>
                                        <label htmlFor={`rata-${ms.id}-${row.number}-reference`} className="label">Riferimento</label>
                                        <input id={`rata-${ms.id}-${row.number}-reference`} name="reference" className="input" />
                                      </div>
                                      <div className="sm:col-span-2">
                                        <SubmitButton variant="primary" className="btn-sm">Registra rata {row.number} · {euro(row.amountCents)}</SubmitButton>
                                      </div>
                                    </form>
                                  </details>
                                ) : null}
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}
                      {canMembership && Number(ms.feeCents || 0) > 0 && String(ms.paymentStatus || "").toLowerCase() !== "esente" && plan.paidCount === 0 && (plan.hasPlan || String(ms.paymentStatus || "").toLowerCase() !== "pagato") ? (
                        <details className="mt-2">
                          <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-nero">{plan.hasPlan ? "Ricalcola piano rate" : "Dividi la quota in rate"}</summary>
                          <form action={saveMembershipInstallmentsAction} className="mt-2 grid gap-2 rounded-xl bg-white/70 p-3 sm:grid-cols-2">
                            <input type="hidden" name="member_id" value={member.id} />
                            <input type="hidden" name="membership_id" value={ms.id} />
                            <input type="hidden" name="back" value={`/gestione/soci/${member.id}`} />
                            <div>
                              <label htmlFor={`rate-${ms.id}-count`} className="label">Numero rate (2-12)</label>
                              <input id={`rate-${ms.id}-count`} name="installment_count" type="number" min={2} max={12} defaultValue={plan.hasPlan ? plan.totalCount : 2} className="input" />
                            </div>
                            <div>
                              <label htmlFor={`rate-${ms.id}-first`} className="label">Prima scadenza</label>
                              <input id={`rate-${ms.id}-first`} name="first_due_date" type="date" defaultValue={plan.hasPlan ? plan.installments[0]?.dueDate || today : today} className="input" />
                            </div>
                            <p className="text-[11px] leading-relaxed text-nero/60 sm:col-span-2">Le rate sono mensili dalla prima scadenza; l&apos;ultima rata assorbe l&apos;arrotondamento. Finché nessuna rata è pagata il piano si può ricalcolare.</p>
                            <div className="sm:col-span-2">
                              <SubmitButton variant="outline" className="btn-sm">Salva piano rate</SubmitButton>
                            </div>
                          </form>
                        </details>
                      ) : null}
                      {canMembership && unpaid ? (
                        <form action={sendMembershipReminderAction} className="mt-2">
                          <input type="hidden" name="membership_id" value={ms.id} />
                          <input type="hidden" name="back" value={`/gestione/soci/${member.id}`} />
                          <SubmitButton variant="outline" className="btn-sm"><Icon name="bell" /> Invia sollecito</SubmitButton>
                        </form>
                      ) : null}
                      {canPay && unpaid && !plan.hasPlan ? (
                        <details className="mt-2">
                          <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-nero">Registra pagamento</summary>
                          <form action={adminRecordPaymentAction} className="mt-3 grid gap-2 rounded-xl bg-white/70 p-3">
                            <input type="hidden" name="member_id" value={member.id} />
                            <input type="hidden" name="target_type" value="membership" />
                            <input type="hidden" name="target_id" value={ms.id} />
                            <input type="hidden" name="back" value={`/gestione/soci/${member.id}`} />
                            <input type="hidden" name="payment_request_id" value={randomToken(8)} />
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label htmlFor="f-amount" className="label">Importo €</label>
                                <input
                                  id="f-amount"
                                  name="amount"
                                  defaultValue={(
                                    (remainingCentsForTarget({ targetType: "membership", target: ms, payments }) ||
                                      Number(ms.feeCents || 0)) /
                                    100
                                  ).toFixed(2).replace(".", ",")}
                                  className="input"
                                />
                              </div>
                              <div>
                                <label htmlFor="f-method" className="label">Metodo</label>
                                <select id="f-method" name="method" className="select">
                                  <option value="bonifico">Bonifico</option>
                                  <option value="contanti">Contanti</option>
                                  <option value="pos">POS</option>
                                  <option value="altro">Altro</option>
                                </select>
                              </div>
                              <div>
                                <label htmlFor="f-paid-on" className="label">Data</label>
                                <input id="f-paid-on" name="paid_on" type="date" defaultValue={today} className="input" />
                              </div>
                              <div>
                                <label htmlFor="f-receipt-no" className="label">Ricevuta</label>
                                <input id="f-receipt-no" name="receipt_no" className="input" />
                              </div>
                            </div>
                            <SubmitButton variant="primary" className="btn-sm">Registra incasso</SubmitButton>
                          </form>
                        </details>
                      ) : null}
                      {paymentLink ? <PaymentLinkBox url={paymentLink} label="Link di pagamento online" /> : null}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-nero/65">Nessun tesseramento registrato.</p>
            )}
            {canMembership ? (
              <details className="mt-5 border-t border-nero/10 pt-4">
                <summary className="cursor-pointer text-sm font-bold uppercase tracking-[0.08em] text-nero">Nuovo tesseramento</summary>
                <form action={adminAddMembershipAction} className="mt-4 grid gap-3 sm:grid-cols-2">
                  <input type="hidden" name="member_id" value={member.id} />
                  <div>
                    <label htmlFor="f-season-year" className="label">Stagione *</label>
                    <input id="f-season-year" name="season_year" type="number" defaultValue={year} required className="input" />
                  </div>
                  <div>
                    <label htmlFor="f-membership-type-id" className="label">Tipo</label>
                    <select id="f-membership-type-id" name="membership_type_id" className="select">
                      <option value="">—</option>
                      {seasonTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="f-federation" className="label">Federazione</label>
                    <input id="f-federation" name="federation" className="input" placeholder="Es. FCI, UISP" />
                  </div>
                  <div>
                    <label htmlFor="f-card-number" className="label">Numero tessera</label>
                    <input id="f-card-number" name="card_number" className="input" />
                  </div>
                  <div>
                    <label htmlFor="f-valid-from" className="label">Valido dal</label>
                    <input id="f-valid-from" name="valid_from" type="date" className="input" />
                  </div>
                  <div>
                    <label htmlFor="f-valid-until" className="label">Valido fino al</label>
                    <input id="f-valid-until" name="valid_until" type="date" className="input" />
                  </div>
                  <div>
                    <label htmlFor="f-fee" className="label">Quota €</label>
                    <input id="f-fee" name="fee" className="input" placeholder="0,00" />
                  </div>
                  <div>
                    <label htmlFor="f-status-2" className="label">Stato</label>
                    <select id="f-status-2" name="status" className="select">
                      <option value="attiva">Attiva</option>
                      <option value="in_attesa">In attesa</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="f-payment-status" className="label">Pagamento</label>
                    <select id="f-payment-status" name="payment_status" className="select">
                      <option value="da_pagare">Da pagare</option>
                      <option value="pagato">Pagato</option>
                      <option value="esente">Esente</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="f-paid-on-2" className="label">Data pagamento</label>
                    <input id="f-paid-on-2" name="paid_on" type="date" className="input" />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="f-notes-2" className="label">Note</label>
                    <input id="f-notes-2" name="notes" className="input" />
                  </div>
                  <div className="sm:col-span-2">
                    <SubmitButton variant="primary" className="btn-sm">Salva tesseramento</SubmitButton>
                  </div>
                </form>
              </details>
            ) : null}
          </section> : null}

          {canWrite ? <section className="card">
            <h2 className="panel-title mb-2">Dati personali (GDPR)</h2>
            <p className="text-sm leading-relaxed text-nero/60">Scarica in JSON tutti i dati collegati alla scheda (anagrafica, tesseramenti, pagamenti, certificati, documenti, ordini, iscrizioni eventi e notifiche). L'esportazione viene registrata nel log attività.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <a href={`/api/export/socio?id=${member.id}`} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm"><Icon name="download" /> Esporta dati socio</a>
            </div>
            {canWrite && !(Array.isArray(member.tags) ? member.tags : []).includes("anonimizzato") ? (
              <details className="mt-4 rounded-xl border border-cyano/20 bg-cyano/[0.04] p-3">
                <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-cyano-dark">Anonimizza scheda (irreversibile)</summary>
                <p className="mt-2 text-xs leading-relaxed text-nero/60">Elimina certificati, documenti e account di accesso; cancella i dati anagrafici e disiscrive la mailing list. I pagamenti restano solo come movimenti contabili non identificativi. L'operazione non si può annullare.</p>
                <form action={adminAnonymizeMemberAction} className="mt-3 grid gap-2">
                  <input type="hidden" name="member_id" value={member.id} />
                  <div>
                    <label htmlFor="f-confirm" className="label">Scrivi ANONIMIZZA per confermare</label>
                    <input id="f-confirm" name="confirm" required placeholder="ANONIMIZZA" autoComplete="off" className="input" />
                  </div>
                  <SubmitButton variant="danger" className="btn-sm"><Icon name="trash" /> Anonimizza socio</SubmitButton>
                </form>
              </details>
            ) : null}
          </section> : null}

          {canPay ? <section className="card">
            <h2 className="panel-title mb-4">Pagamenti registrati</h2>
            {payments.length ? (
              <div className="space-y-2">
                {payments.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-nero/10 bg-paper/60 px-4 py-2.5 text-sm">
                    <div>
                      <div className="font-semibold">{euro(p.amountCents)} · {p.method || "—"}</div>
                      <div className="text-xs text-nero/65">{formatDate(p.paidOn)} · {p.targetType || "pagamento"}{p.receiptNo ? ` · ricevuta ${p.receiptNo}` : ""}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {p.targetType === "membership" ? <Badge tone="ok">Quota</Badge> : p.targetType === "clothing_order" ? <Badge tone="info">Vestiario</Badge> : <Badge tone="neutral">Evento</Badge>}
                      {canPay ? (
                        <Link href={`/gestione/pagamenti/${p.id}/ricevuta`} className="btn-outline btn-sm">
                          <Icon name="file" /> Ricevuta
                        </Link>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-nero/65">Nessun pagamento registrato.</p>
            )}
          </section> : null}

          {canOrders ? <section className="card">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="panel-title">Ordini vestiario</h2>
              <div className="flex items-center gap-4">
                <Link href={`/gestione/vestiario/ritiri/${id}`} className="text-xs font-bold uppercase tracking-[0.1em] text-nero/65 hover:text-nero">Ritiri</Link>
                <Link href="/gestione/vestiario" className="text-xs font-bold uppercase tracking-[0.1em] text-nero/65 hover:text-nero">Sezione</Link>
              </div>
            </div>
            {orders.length ? (
              <div className="space-y-2">
                {orders.map((o) => {
                  const payable = stripeState.availability.ready
                    ? resolveStripePaymentTarget({ targetType: "clothing_order", targetId: o.id, order: o, member })
                    : null;
                  const paymentLink = payable?.ok ? stripePaymentLinkFor(stripeState, "clothing_order", o.id) : "";
                  return (
                  <div key={o.id} className="rounded-xl border border-nero/10 bg-paper/60 px-4 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-mono text-xs font-bold">{o.orderNumber}</div>
                        <div className="text-xs text-nero/65">{formatDate(o.submittedAt)} · {euro(o.totalCents)}</div>
                        {o.deliveredAt ? <div className="text-[11px] text-nero/65">Consegnato il {formatDateTime(o.deliveredAt)}{o.pickedUpBy ? ` · ritirato da ${o.pickedUpBy}` : ""}</div> : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={orderStatusTone(o.status)}>{orderStatusLabel(o.status)}</Badge>
                        <Badge tone={o.paymentStatus === "pagato" || o.paymentStatus === "esente" ? "ok" : "warn"}>{paymentStatusLabel(o.paymentStatus)}</Badge>
                      </div>
                    </div>
                    {paymentLink ? <PaymentLinkBox url={paymentLink} label="Link di pagamento online" /> : null}
                  </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-nero/65">Nessun ordine.</p>
            )}
          </section> : null}

          {pendingMembership ? (
            <p className="text-xs leading-relaxed text-nero/65">Ultimo aggiornamento scheda: {formatDateTime(member.updatedAt || member.createdAt)}. I pagamenti registrati qui sopra sono visibili anche nella sezione Tesseramenti.</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

