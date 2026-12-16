import Link from "next/link";
import { notFound } from "next/navigation";
import { Query } from "node-appwrite";
import { Badge, Icon, Notice, PageHeader } from "@/components/ui";
import { hasPermission, requireStaffPage } from "@/lib/auth";
import { getRowSafe, listAllRows, safeListRows } from "@/lib/appwrite/server";
import {
  certificateStatus,
  membershipStatusLabel,
  orderStatusLabel,
  paymentStatusLabel,
} from "@/lib/domain";
import {
  adminAddMembershipAction,
  adminAnonymizeMemberAction,
  adminRecordPaymentAction,
  adminSaveMemberAction,
  adminSetMemberStatusAction,
  adminUploadCertificateAction,
  adminUploadDocumentAction,
} from "@/app/actions";
import { euro, formatDate, formatDateTime, fullName, todayInRome } from "@/lib/utils";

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
  const member = await getRowSafe("members", id).catch(() => null);
  if (!member) notFound();
  const [certs, docs, memberships, payments, orders, types] = await Promise.all([
    listAllRows("medical_certificates", [Query.equal("member_id", [id])], 500).catch(() => []),
    listAllRows("member_documents", [Query.equal("member_id", [id])], 500).catch(() => []),
    listAllRows("memberships", [Query.equal("member_id", [id])], 500).catch(() => []),
    listAllRows("payments", [Query.equal("member_id", [id])], 500).catch(() => []),
    safeListRows("clothing_orders", [Query.equal("member_id", [id])], 100),
    listAllRows("membership_types", [], 100).catch(() => []),
  ]);
  certs.sort((a, b) => String(b.uploaded_at || "").localeCompare(String(a.uploaded_at || "")));
  memberships.sort((a, b) => Number(b.season_year || 0) - Number(a.season_year || 0));
  payments.sort((a, b) => String(b.paid_on || b.created_at || "").localeCompare(String(a.paid_on || a.created_at || "")));
  const canWrite = hasPermission(session, "members.write");
  const canVerify = hasPermission(session, "certificates.verify");
  const canMembership = hasPermission(session, "memberships.manage");
  const canPay = hasPermission(session, "payments.manage");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const year = Number(todayInRome().slice(0, 4));
  const pendingMembership = memberships.find((m) => m.payment_status !== "pagato" && m.payment_status !== "esente");

  return (
    <div>
      <Link href="/gestione/soci" className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/50 hover:text-nero">
        <Icon name="arrow" className="rotate-180" /> Elenco soci
      </Link>
      <PageHeader
        kicker="Scheda socio"
        title={fullName(member)}
        intro={`${member.email || "Nessuna email"}${member.fiscal_code ? ` Â· ${member.fiscal_code}` : ""}${member.joined_on ? ` Â· socio dal ${formatDate(member.joined_on)}` : ""}`}
        actions={
          <>
            <Badge tone={member.status === "attivo" ? "ok" : member.status === "in_attesa" ? "warn" : "neutral"}>{member.status || "â€”"}</Badge>
            {canWrite && member.status !== "attivo" ? (
              <form action={adminSetMemberStatusAction}>
                <input type="hidden" name="member_id" value={member.$id} />
                <input type="hidden" name="status" value="attivo" />
                <button type="submit" className="btn-primary btn-sm"><Icon name="check" /> Approva e attiva</button>
              </form>
            ) : null}
          </>
        }
      />
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok ? <Notice tone="ok" className="mb-6">Operazione completata ({ok}).</Notice> : null}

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
                        <input type="hidden" name="member_id" value={member.$id} />
                        <input type="hidden" name="status" value={s} />
                        <button type="submit" className="w-full rounded-lg px-3 py-2 text-left text-sm font-semibold hover:bg-nero/[0.06]">{s}</button>
                      </form>
                    ))}
                  </div>
                </details>
              ) : null}
            </div>
            <form action={adminSaveMemberAction} className="grid gap-4 sm:grid-cols-2">
              <input type="hidden" name="member_id" value={member.$id} />
              <div>
                <label className="label">Nome</label>
                <input name="first_name" defaultValue={member.first_name || ""} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label className="label">Cognome</label>
                <input name="last_name" defaultValue={member.last_name || ""} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label className="label">Email</label>
                <input name="email" type="email" defaultValue={member.email || ""} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label className="label">Telefono</label>
                <input name="phone" defaultValue={member.phone || ""} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label className="label">Codice fiscale</label>
                <input name="fiscal_code" defaultValue={member.fiscal_code || ""} disabled={!canWrite} className="input uppercase" />
              </div>
              <div>
                <label className="label">Data di nascita</label>
                <input name="birth_date" type="date" defaultValue={member.birth_date || ""} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label className="label">Genere</label>
                <select name="gender" defaultValue={member.gender || ""} disabled={!canWrite} className="select">
                  <option value="">â€”</option>
                  <option value="M">Uomo</option>
                  <option value="F">Donna</option>
                  <option value="Altro">Altro</option>
                </select>
              </div>
              <div>
                <label className="label">Stato</label>
                <select name="status" defaultValue={member.status || "attivo"} disabled={!canWrite} className="select">
                  <option value="in_attesa">In attesa</option>
                  <option value="attivo">Attivo</option>
                  <option value="sospeso">Sospeso</option>
                  <option value="cessato">Cessato</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="label">Indirizzo</label>
                <input name="address" defaultValue={member.address || ""} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label className="label">CittÃ </label>
                <input name="city" defaultValue={member.city || ""} disabled={!canWrite} className="input" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Provincia</label>
                  <input name="province" defaultValue={member.province || ""} disabled={!canWrite} className="input uppercase" />
                </div>
                <div>
                  <label className="label">CAP</label>
                  <input name="postal_code" defaultValue={member.postal_code || ""} disabled={!canWrite} className="input" />
                </div>
              </div>
              <div>
                <label className="label">Nazione</label>
                <input name="country" defaultValue={member.country || "Italia"} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label className="label">Taglia</label>
                <input name="jersey_size" defaultValue={member.jersey_size || ""} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label className="label">Iscritto dal</label>
                <input name="joined_on" type="date" defaultValue={member.joined_on || ""} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label className="label">Tag</label>
                <input name="tags" defaultValue={(member.tags || []).join(", ")} disabled={!canWrite} className="input" placeholder="Es. under23, agonista" />
              </div>
              <div>
                <label className="label">Tutore</label>
                <input name="guardian_name" defaultValue={member.guardian_name || ""} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label className="label">Telefono tutore</label>
                <input name="guardian_phone" defaultValue={member.guardian_phone || ""} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label className="label">Email tutore</label>
                <input name="guardian_email" type="email" defaultValue={member.guardian_email || ""} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label className="label">Contatto emergenza</label>
                <input name="emergency_name" defaultValue={member.emergency_name || ""} disabled={!canWrite} className="input" />
              </div>
              <div>
                <label className="label">Telefono emergenza</label>
                <input name="emergency_phone" defaultValue={member.emergency_phone || ""} disabled={!canWrite} className="input" />
              </div>
              <div className="sm:col-span-2">
                <label className="label">Note interne</label>
                <textarea name="notes" defaultValue={member.notes || ""} disabled={!canWrite} className="textarea" />
              </div>
              {canWrite ? (
                <div className="sm:col-span-2">
                  <button type="submit" className="btn-primary">Salva scheda <Icon name="check" /></button>
                </div>
              ) : null}
            </form>
          </section>

          <section className="card">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="panel-title">Certificati medici</h2>
              <Link href="/gestione/certificati" className="text-xs font-bold uppercase tracking-[0.1em] text-nero/50 hover:text-nero">Coda verifica</Link>
            </div>
            {certs.length ? (
              <div className="space-y-2.5">
                {certs.map((c) => {
                  const st = certificateStatus(c);
                  return (
                    <div key={c.$id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-nero/10 bg-paper/60 px-4 py-3">
                      <div>
                        <div className="text-sm font-semibold capitalize">{c.cert_type || "certificato"} Â· scadenza {formatDate(c.expires_on)}</div>
                        <div className="text-xs text-nero/45">Caricato {formatDate(c.uploaded_at)}{c.file_name ? ` Â· ${c.file_name}` : ""}</div>
                        {c.rejection_reason ? <div className="mt-1 text-xs font-semibold text-cyano">{c.rejection_reason}</div> : null}
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone={st.tone}>{st.label}</Badge>
                        {c.file_id ? <a href={`/api/documenti?tipo=certificato&id=${c.$id}`} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm"><Icon name="external" /> File</a> : null}
                        {c.review_status === "in_attesa" && canVerify ? <Link href="/gestione/certificati" className="btn-dark btn-sm">Verifica</Link> : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-nero/55">Nessun certificato caricato.</p>
            )}
            {canVerify ? (
              <form action={adminUploadCertificateAction} className="mt-5 grid gap-3 border-t border-nero/10 pt-5 sm:grid-cols-2">
                <input type="hidden" name="member_id" value={member.$id} />
                <input type="hidden" name="back" value={`/gestione/soci/${member.$id}`} />
                <div>
                  <label className="label">Tipo</label>
                  <select name="cert_type" className="select">
                    <option value="agonistico">Agonistico</option>
                    <option value="non_agonistico">Non agonistico</option>
                    <option value="altro">Altro</option>
                  </select>
                </div>
                <div>
                  <label className="label">Scadenza *</label>
                  <input name="expires_on" type="date" required className="input" />
                </div>
                <div>
                  <label className="label">Emissione</label>
                  <input name="issued_on" type="date" className="input" />
                </div>
                <div>
                  <label className="label">Medico</label>
                  <input name="doctor_name" className="input" />
                </div>
                <div className="sm:col-span-2">
                  <label className="label">File</label>
                  <input name="file" type="file" required accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*" className="input py-2" />
                </div>
                <div className="sm:col-span-2">
                  <button type="submit" className="btn-dark btn-sm"><Icon name="upload" /> Carica certificato per il socio</button>
                </div>
              </form>
            ) : null}
          </section>

          <section className="card">
            <h2 className="panel-title mb-4">Altri documenti</h2>
            {docs.length ? (
              <div className="space-y-2">
                {docs.map((d) => (
                  <div key={d.$id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-nero/10 bg-paper/60 px-4 py-3">
                    <div>
                      <div className="text-sm font-semibold">{d.title || d.file_name}</div>
                      <div className="text-xs text-nero/45">{d.doc_type || "documento"}{d.expires_on ? ` Â· ${formatDate(d.expires_on)}` : ""} Â· caricato {formatDate(d.uploaded_at)}</div>
                    </div>
                    {d.file_id ? <a href={`/api/documenti?tipo=documento&id=${d.$id}`} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm">Apri <Icon name="external" /></a> : null}
                  </div>
                ))}
              </div>
            ) : (
              <p className="mb-3 text-sm text-nero/55">Nessun documento aggiuntivo.</p>
            )}
            {canWrite ? (
              <form action={adminUploadDocumentAction} className="mt-5 grid gap-3 border-t border-nero/10 pt-5 sm:grid-cols-2">
                <input type="hidden" name="member_id" value={member.$id} />
                <input type="hidden" name="back" value={`/gestione/soci/${member.$id}`} />
                <div>
                  <label className="label">Tipo</label>
                  <select name="doc_type" className="select">
                    <option value="identita">Documento di identitÃ </option>
                    <option value="modulistica">Modulistica firmata</option>
                    <option value="liberatoria">Liberatoria</option>
                    <option value="documento">Altro</option>
                  </select>
                </div>
                <div>
                  <label className="label">Titolo</label>
                  <input name="title" className="input" />
                </div>
                <div>
                  <label className="label">Scadenza</label>
                  <input name="expires_on" type="date" className="input" />
                </div>
                <div>
                  <label className="label">File</label>
                  <input name="file" type="file" required accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,application/pdf,image/*" className="input py-2" />
                </div>
                <div className="sm:col-span-2">
                  <button type="submit" className="btn-dark btn-sm"><Icon name="upload" /> Carica documento</button>
                </div>
              </form>
            ) : null}
          </section>
        </div>

        <div className="space-y-6">
          <section className="card">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="panel-title">Tesseramenti</h2>
              <Badge tone="neutral">{memberships.length}</Badge>
            </div>
            {memberships.length ? (
              <div className="space-y-2.5">
                {memberships.map((ms) => (
                  <div key={ms.$id} className="rounded-xl border border-nero/10 bg-paper/60 px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold">{ms.season_year} Â· {ms.membership_type_name || "Tesseramento"}</div>
                        <div className="text-xs text-nero/45">{formatDate(ms.valid_from)} â†’ {formatDate(ms.valid_until)}{ms.federation ? ` Â· ${ms.federation}` : ""}{ms.card_number ? ` Â· ${ms.card_number}` : ""}</div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge tone={ms.status === "attiva" ? "ok" : "neutral"}>{membershipStatusLabel(ms.status)}</Badge>
                        <Badge tone={ms.payment_status === "pagato" || ms.payment_status === "esente" ? "ok" : "warn"}>{paymentStatusLabel(ms.payment_status)}</Badge>
                      </div>
                    </div>
                    <div className="mt-1 text-xs font-semibold text-nero/60">{euro(ms.fee_cents)}</div>
                    {canPay && !["pagato", "esente"].includes(ms.payment_status) ? (
                      <details className="mt-2">
                        <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-nero">Registra pagamento</summary>
                        <form action={adminRecordPaymentAction} className="mt-3 grid gap-2 rounded-xl bg-white/70 p-3">
                          <input type="hidden" name="member_id" value={member.$id} />
                          <input type="hidden" name="target_type" value="membership" />
                          <input type="hidden" name="target_id" value={ms.$id} />
                          <input type="hidden" name="back" value={`/gestione/soci/${member.$id}`} />
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="label">Importo â‚¬</label>
                              <input name="amount" defaultValue={(Number(ms.fee_cents || 0) / 100).toFixed(2).replace(".", ",")} className="input" />
                            </div>
                            <div>
                              <label className="label">Metodo</label>
                              <select name="method" className="select">
                                <option value="bonifico">Bonifico</option>
                                <option value="contanti">Contanti</option>
                                <option value="pos">POS</option>
                                <option value="altro">Altro</option>
                              </select>
                            </div>
                            <div>
                              <label className="label">Data</label>
                              <input name="paid_on" type="date" defaultValue={todayInRome()} className="input" />
                            </div>
                            <div>
                              <label className="label">Ricevuta</label>
                              <input name="receipt_no" className="input" />
                            </div>
                          </div>
                          <label className="flex items-center gap-2 text-xs font-semibold"><input type="checkbox" name="mark_paid" defaultChecked className="checkbox" /> Segna come pagato</label>
                          <button type="submit" className="btn-primary btn-sm">Registra incasso</button>
                        </form>
                      </details>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-nero/55">Nessun tesseramento registrato.</p>
            )}
            {canMembership ? (
              <details className="mt-5 border-t border-nero/10 pt-4">
                <summary className="cursor-pointer text-sm font-bold uppercase tracking-[0.08em] text-nero">Nuovo tesseramento</summary>
                <form action={adminAddMembershipAction} className="mt-4 grid gap-3 sm:grid-cols-2">
                  <input type="hidden" name="member_id" value={member.$id} />
                  <div>
                    <label className="label">Stagione *</label>
                    <input name="season_year" type="number" defaultValue={year} required className="input" />
                  </div>
                  <div>
                    <label className="label">Tipo</label>
                    <select name="membership_type_id" className="select">
                      <option value="">â€”</option>
                      {types.map((t) => <option key={t.$id} value={t.$id}>{t.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="label">Federazione</label>
                    <input name="federation" className="input" placeholder="Es. FCI, UISP" />
                  </div>
                  <div>
                    <label className="label">Numero tessera</label>
                    <input name="card_number" className="input" />
                  </div>
                  <div>
                    <label className="label">Valido dal</label>
                    <input name="valid_from" type="date" className="input" />
                  </div>
                  <div>
                    <label className="label">Valido fino al</label>
                    <input name="valid_until" type="date" className="input" />
                  </div>
                  <div>
                    <label className="label">Quota â‚¬</label>
                    <input name="fee" className="input" placeholder="0,00" />
                  </div>
                  <div>
                    <label className="label">Stato</label>
                    <select name="status" className="select">
                      <option value="attiva">Attiva</option>
                      <option value="in_attesa">In attesa</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">Pagamento</label>
                    <select name="payment_status" className="select">
                      <option value="da_pagare">Da pagare</option>
                      <option value="pagato">Pagato</option>
                      <option value="esente">Esente</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">Data pagamento</label>
                    <input name="paid_on" type="date" className="input" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="label">Note</label>
                    <input name="notes" className="input" />
                  </div>
                  <div className="sm:col-span-2">
                    <button type="submit" className="btn-primary btn-sm">Salva tesseramento</button>
                  </div>
                </form>
              </details>
            ) : null}
          </section>

          <section className="card">
            <h2 className="panel-title mb-2">Dati personali (GDPR)</h2>
            <p className="text-sm leading-relaxed text-nero/60">Scarica in JSON tutti i dati collegati alla scheda (anagrafica, tesseramenti, pagamenti, certificati, documenti, ordini, iscrizioni eventi e notifiche). L&apos;esportazione viene registrata nel log attivitÃ .</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <a href={`/api/export/socio?id=${member.$id}`} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm"><Icon name="download" /> Esporta dati socio</a>
            </div>
            {canWrite && !(Array.isArray(member.tags) ? member.tags : []).includes("anonimizzato") ? (
              <details className="mt-4 rounded-xl border border-cyano/20 bg-cyano/[0.04] p-3">
                <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-cyano">Anonimizza scheda (irreversibile)</summary>
                <p className="mt-2 text-xs leading-relaxed text-nero/60">Elimina certificati, documenti e account di accesso; cancella i dati anagrafici e disiscrive la mailing list. I pagamenti restano solo come movimenti contabili non identificativi. L&apos;operazione non si puÃ² annullare.</p>
                <form action={adminAnonymizeMemberAction} className="mt-3 grid gap-2">
                  <input type="hidden" name="member_id" value={member.$id} />
                  <div>
                    <label className="label">Scrivi ANONIMIZZA per confermare</label>
                    <input name="confirm" required placeholder="ANONIMIZZA" autoComplete="off" className="input" />
                  </div>
                  <button type="submit" className="btn-danger btn-sm"><Icon name="trash" /> Anonimizza socio</button>
                </form>
              </details>
            ) : null}
          </section>

          <section className="card">
            <h2 className="panel-title mb-4">Pagamenti registrati</h2>
            {payments.length ? (
              <div className="space-y-2">
                {payments.map((p) => (
                  <div key={p.$id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-nero/10 bg-paper/60 px-4 py-2.5 text-sm">
                    <div>
                      <div className="font-semibold">{euro(p.amount_cents)} Â· {p.method || "â€”"}</div>
                      <div className="text-xs text-nero/45">{formatDate(p.paid_on)} Â· {p.target_type || "pagamento"}{p.receipt_no ? ` Â· ricevuta ${p.receipt_no}` : ""}</div>
                    </div>
                    {p.target_type === "membership" ? <Badge tone="ok">Quota</Badge> : p.target_type === "clothing_order" ? <Badge tone="info">Vestiario</Badge> : <Badge tone="neutral">Evento</Badge>}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-nero/55">Nessun pagamento registrato.</p>
            )}
          </section>

          <section className="card">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="panel-title">Ordini vestiario</h2>
              <Link href="/gestione/vestiario" className="text-xs font-bold uppercase tracking-[0.1em] text-nero/50 hover:text-nero">Sezione</Link>
            </div>
            {orders.length ? (
              <div className="space-y-2">
                {orders.map((o) => (
                  <div key={o.$id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-nero/10 bg-paper/60 px-4 py-2.5">
                    <div>
                      <div className="font-mono text-xs font-bold">{o.order_number}</div>
                      <div className="text-xs text-nero/45">{formatDate(o.submitted_at)} Â· {euro(o.total_cents)}</div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone="info">{orderStatusLabel(o.status)}</Badge>
                      <Badge tone={o.payment_status === "pagato" || o.payment_status === "esente" ? "ok" : "warn"}>{paymentStatusLabel(o.payment_status)}</Badge>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-nero/55">Nessun ordine.</p>
            )}
          </section>

          {pendingMembership ? (
            <p className="text-xs leading-relaxed text-nero/45">Ultimo aggiornamento scheda: {formatDateTime(member.updated_at || member.created_at)}. I pagamenti registrati qui sopra sono visibili anche nella sezione Tesseramenti.</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

