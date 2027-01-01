import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, StatCard, SubmitButton } from "@/components/ui";
import { ActionsMenu } from "@/components/client/ActionsMenu";
import { requireStaffPage, hasPermission } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/firebase";
import { membershipStatusLabel, paymentStatusLabel } from "@/lib/domain";
import { adminRecordPaymentAction, adminSaveMembershipTypeAction, sendBulkMembershipRemindersAction, sendMembershipReminderAction } from "@/app/actions";
import { euro, formatDate, fullName, getErrorMessage, randomToken, todayInRome } from "@/lib/utils";
import { exportUrl, sortMembershipsForList } from "@/lib/exports";
import {
  MEMBERSHIP_PAYMENT_STATUSES,
  filterMembershipsForList,
  normalizeMembershipFilters,
} from "@/lib/membership-filters";
import {
  effectiveMembershipPaymentStatus,
  summarizeMembershipInstallments,
} from "@/lib/membership-installments";
import { membershipTypesForSeason } from "@/lib/seasons";
import { getSeasonSettings } from "@/lib/seasons-server";
import { remainingCentsForTarget } from "@/lib/payment-balance";
import { MembershipImportForm } from "@/components/client/MembershipImportForm";

export const dynamic = "force-dynamic";

export const metadata = { title: "Tesseramenti" };

export default async function MembershipsAdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const session = await requireStaffPage("memberships.manage");
  const activeSeason = await getSeasonSettings();
  const activeYear = activeSeason.activeYear;
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const msg = typeof sp.msg === "string" ? sp.msg.slice(0, 240) : "";
  const importCount = typeof sp.importate === "string" ? sp.importate.trim() : "";
  const importDuplicates = typeof sp.duplicati === "string" ? sp.duplicati.trim() : "";
  const canPay = hasPermission(session, "payments.manage");
  const filters = normalizeMembershipFilters({
    stagione: typeof sp.stagione === "string" ? sp.stagione : String(activeYear),
    tipo: typeof sp.tipo === "string" ? sp.tipo : "",
    pagamento: typeof sp.pagamento === "string" ? sp.pagamento : "",
  });
  let memberships: any[] = [];
  let members: any[] = [];
  let types: any[] = [];
  let payments: any[] = [];
  let loadError = "";
  try {
    [memberships, members, types, payments] = await Promise.all([
      listAllDocs(COLLECTIONS.memberships, [], null, 5000),
      listAllDocs(COLLECTIONS.members, [], null, 5000),
      listAllDocs(COLLECTIONS.membershipTypes, [], null, 100),
      listAllDocs(COLLECTIONS.payments, [], null, 5000),
    ]);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const membersById: Record<string, any> = {};
  for (const m of members) membersById[m.id] = m;
  memberships = sortMembershipsForList(memberships);
  const today = todayInRome();
  const year = activeYear;
  const current = memberships.filter((m) => Number(m.seasonYear) === year);
  const active = current.filter((m) => m.status === "attiva");
  const paid = current.filter((m) => ["pagato", "esente"].includes(effectiveMembershipPaymentStatus(m, today)));
  const due = current.filter((m) => !["pagato", "esente"].includes(effectiveMembershipPaymentStatus(m, today)));
  const totalDue = due.reduce((sum, m) => {
    const plan = summarizeMembershipInstallments(m, today);
    return sum + (plan.hasPlan ? plan.remainingCents : Number(m.feeCents || 0));
  }, 0);
  const unpaidMembers = members.filter((m) => m.status === "attivo" && !current.some((ms) => ms.memberId === m.id));
  const filtered = filterMembershipsForList(memberships, filters);
  const hasFilters = Boolean(filters.type || filters.payment || (filters.season && filters.season !== String(activeYear)));
  const exportFilters = { stagione: filters.season, tipo: filters.type, pagamento: filters.payment };
  const seasonOptions = Array.from(
    new Set([
      String(activeYear),
      ...(filters.season ? [filters.season] : []),
      ...memberships.map((m) => String(m.seasonYear ?? "").trim()).filter((y) => /^\d{4}$/.test(y)),
    ]),
  )
    .sort()
    .reverse();
  const typesForSeason = membershipTypesForSeason(types, activeYear);
  const typeOptions = Array.from(
    new Set([
      ...types.map((t) => String(t.name || "").trim()),
      ...memberships.map((m) => String(m.membershipTypeName || "").trim()),
      ...(filters.type ? [filters.type] : []),
    ].filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b, "it", { sensitivity: "base" }));

  return (
    <div>
      <PageHeader
        kicker="Tessere e quote"
        title="Tesseramenti."
        intro="Gestisci tesseramenti associativi e federali, quote e incassi registrati manualmente. Le scadenze vengono ricordate automaticamente ai soci."
        actions={
          <>
            <form action={sendBulkMembershipRemindersAction}>
              <input type="hidden" name="back" value="/gestione/tesseramenti" />
              <SubmitButton variant="outline" className="btn-sm"><Icon name="bell" /> Invia solleciti ai non pagati</SubmitButton>
            </form>
            <a href="#nuovo-tipo" className="btn-primary btn-sm"><Icon name="plus" /> Nuovo tipo</a>
            <ActionsMenu label="Altro">
              <Link href="/gestione/soci" className="actions-menu-item"><Icon name="users" /> Soci</Link>
              {canPay ? (
                <Link href="/gestione/pagamenti/prima-nota" className="actions-menu-item"><Icon name="file" /> Prima nota contabile</Link>
              ) : null}
            </ActionsMenu>
          </>
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok === "pagamento" ? <Notice tone="ok" className="mb-6">Pagamento registrato e stato aggiornato.</Notice> : null}
      {ok === "sollecito" && msg ? <Notice tone="ok" className="mb-6">{msg}</Notice> : null}
      {ok === "solleciti" && msg ? <Notice tone="ok" className="mb-6">{msg}</Notice> : null}
      {ok === "tipo" ? <Notice tone="ok" className="mb-6">Nuovo tipo di tesseramento aggiunto.</Notice> : null}
      {ok === "tesseramenti-importati" ? (
        <Notice tone="ok" className="mb-6">
          Tesseramenti importati{importCount ? `: ${importCount}` : ""}.
          {importDuplicates ? ` Possibili duplicati segnalati: ${importDuplicates}.` : ""}
        </Notice>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={`Tesseramenti ${year}`} value={String(current.length)} hint={`${active.length} attivi`} />
        <StatCard label="Quote incassate" value={String(paid.length)} hint={`su ${current.length} tesseramenti`} />
        <StatCard label="Quote da incassare" value={String(due.length)} hint={`${euro(totalDue)} attesi`} />
        <StatCard label="Soci attivi senza tessera" value={String(unpaidMembers.length)} hint="Da verificare con la segreteria" />
      </div>

      <form method="get" className="card-flat mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-[150px_1fr_190px_auto]">
        <div>
          <label className="label" htmlFor="ms-season">Stagione</label>
          <select id="ms-season" name="stagione" defaultValue={filters.season} className="select">
            <option value="">Tutte</option>
            {seasonOptions.map((season) => (
              <option key={season} value={season}>{season}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="ms-type">Tipo di tesseramento</label>
          <select id="ms-type" name="tipo" defaultValue={filters.type} className="select">
            <option value="">Tutti</option>
            {typeOptions.map((type) => (
              <option key={type} value={type}>{type}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="ms-payment">Stato del pagamento</label>
          <select id="ms-payment" name="pagamento" defaultValue={filters.payment} className="select">
            <option value="">Tutti</option>
            {MEMBERSHIP_PAYMENT_STATUSES.map((status) => (
              <option key={status.value} value={status.value}>{status.label}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <SubmitButton variant="dark"><Icon name="search" /> Filtra</SubmitButton>
          <a href="/gestione/tesseramenti" className="btn-ghost">Azzera filtri</a>
        </div>
      </form>

      <div className="card mt-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Elenco tesseramenti</h2>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/60">{filtered.length} risultati</span>
            <a href={exportUrl("tesseramenti", "csv", exportFilters)} className="btn-outline btn-sm"><Icon name="download" /> CSV</a>
            <a href={exportUrl("tesseramenti", "xlsx", exportFilters)} className="btn-outline btn-sm"><Icon name="download" /> XLSX</a>
          </div>
        </div>
        {filtered.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr>
                  <th>Socio</th>
                  <th>Stagione / tipo</th>
                  <th>Validità </th>
                  <th>Quota</th>
                  <th>Stato</th>
                  <th>Pagamento</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, 300).map((ms) => {
                  const member = membersById[ms.memberId];
                  const paymentStatus = effectiveMembershipPaymentStatus(ms, today);
                  const unpaid = !["pagato", "esente"].includes(paymentStatus);
                  const plan = summarizeMembershipInstallments(ms, today);
                  return (
                    <tr key={ms.id}>
                      <td>
                        {member ? (
                          <Link href={`/gestione/soci/${member.id}`} className="font-semibold hover:text-nero">{fullName(member)}</Link>
                        ) : (
                          <span className="text-nero/65">Socio non trovato</span>
                        )}
                        <div className="text-xs text-nero/65">{member?.email || "—"}</div>
                      </td>
                      <td>
                        <div className="font-semibold">{ms.seasonYear}</div>
                        <div className="text-xs text-nero/65">{ms.membershipTypeName || "—"}{ms.federation ? ` · ${ms.federation}` : ""}{ms.cardNumber ? ` · ${ms.cardNumber}` : ""}</div>
                      </td>
                      <td className="whitespace-nowrap text-xs text-nero/60">{formatDate(ms.validFrom)} → {formatDate(ms.validUntil)}</td>
                      <td className="font-semibold">{euro(ms.feeCents)}</td>
                      <td><Badge tone={ms.status === "attiva" ? "ok" : "neutral"}>{membershipStatusLabel(ms.status)}</Badge></td>
                      <td>
                        <Badge tone={unpaid ? "warn" : "ok"}>{paymentStatusLabel(paymentStatus)}</Badge>
                        {plan.hasPlan ? (
                          <div className="mt-1 text-[11px] text-nero/65">{plan.paidCount}/{plan.totalCount} rate · saldo {euro(plan.remainingCents)}</div>
                        ) : ms.paidOn ? (
                          <div className="mt-1 text-[11px] text-nero/65">{formatDate(ms.paidOn)}{ms.paymentMethod ? ` · ${ms.paymentMethod}` : ""}</div>
                        ) : null}
                      </td>
                      <td>
                        {unpaid ? (
                          <div className="flex flex-wrap items-start gap-2">
                            <form action={sendMembershipReminderAction}>
                              <input type="hidden" name="membership_id" value={ms.id} />
                              <input type="hidden" name="back" value="/gestione/tesseramenti" />
                              <SubmitButton variant="outline" className="btn-sm"><Icon name="bell" /> Invia sollecito</SubmitButton>
                            </form>
                            {canPay && plan.hasPlan ? (
                              <Link href={`/gestione/soci/${ms.memberId}`} className="btn-dark btn-sm">Gestisci rate</Link>
                            ) : null}
                            {canPay && !plan.hasPlan ? (
                              <details>
                                <summary className="btn-dark btn-sm cursor-pointer list-none">Incassa</summary>
                                <div className="mt-2 w-[min(300px,calc(100vw-2.5rem))] rounded-2xl border border-nero/10 bg-cream p-4 shadow-lg">
                                  <form action={adminRecordPaymentAction} className="grid gap-3">
                                    <input type="hidden" name="member_id" value={ms.memberId} />
                                    <input type="hidden" name="target_type" value="membership" />
                                    <input type="hidden" name="target_id" value={ms.id} />
                                    <input type="hidden" name="back" value="/gestione/tesseramenti" />
                                    <input type="hidden" name="payment_request_id" value={randomToken(8)} />
                                    <div className="grid grid-cols-2 gap-3">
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
                                        <input id="f-paid-on" name="paid_on" type="date" defaultValue={todayInRome()} className="input" />
                                      </div>
                                      <div>
                                        <label htmlFor="f-receipt-no" className="label">Ricevuta</label>
                                        <input id="f-receipt-no" name="receipt_no" className="input" />
                                      </div>
                                    </div>
                                    <div>
                                      <label htmlFor="f-reference" className="label">Riferimento</label>
                                      <input id="f-reference" name="reference" className="input" placeholder="CRO, note…" />
                                    </div>
                                    <SubmitButton variant="primary" className="btn-sm w-full">Registra incasso</SubmitButton>
                                  </form>
                                </div>
                              </details>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-xs text-nero/35">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filtered.length > 300 ? <p className="mt-3 text-xs text-nero/65">Mostrati i primi 300 tesseramenti.</p> : null}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-nero/20 bg-paper/60 px-5 py-10 text-center text-sm text-nero/65">
            {hasFilters
              ? "Nessun tesseramento corrisponde ai filtri."
              : "Nessun tesseramento registrato. Apri la scheda di un socio per aggiungerne uno."}
          </div>
        )}
      </div>

      <section id="importa-tesseramenti" className="card mt-6">
        <div className="mb-5">
          <div className="kicker mb-1">Importazione</div>
          <h2 className="panel-title">Importa tesseramenti</h2>
          <p className="mt-1 text-sm text-nero/65">
            Carica un file CSV o XLSX con colonne Stagione, Socio (codice fiscale o email), Tipo di tesseramento, Numero
            tessera, Quota, Stato pagamento e Note (anche con intestazioni simili): l&apos;anteprima abbina i soci,
            valida stagione, quota e stato pagamento e mostra righe valide, avvisi, scarti e possibili duplicati per socio
            e stagione prima di creare i tesseramenti in elenco.
          </p>
        </div>
        <MembershipImportForm />
      </section>

      {unpaidMembers.length ? (
        <section className="card mt-6">
          <h2 className="panel-title mb-3">Soci attivi senza tesseramento {year}</h2>
          <div className="flex flex-wrap gap-2">
            {unpaidMembers.map((m) => (
              <Link key={m.id} href={`/gestione/soci/${m.id}`} className="rounded-full border border-nero/15 px-3 py-1.5 text-xs font-semibold hover:border-nero/40">{fullName(m)}</Link>
            ))}
          </div>
        </section>
      ) : null}

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <section className="card">
          <h2 className="panel-title mb-2">Tipi di tesseramento · stagione {activeYear}</h2>
          <p className="mb-4 text-xs leading-relaxed text-nero/65">I tipi senza stagione restano disponibili come predefiniti del club; quelli creati da qui appartengono alla stagione attiva.</p>
          <div className="flex flex-wrap gap-2">
            {typesForSeason.map((t) => (
              <div key={t.id} className="rounded-xl border border-nero/10 bg-paper/60 px-4 py-2.5 text-sm">
                <span className="font-semibold">{t.name}</span>
                <span className="ml-2 text-xs text-nero/65">{euro(t.defaultFeeCents)}{t.active === false ? " · disattivo" : ""}</span>
              </div>
            ))}
          </div>
          {!typesForSeason.length ? <p className="text-sm text-nero/65">Nessun tipo di tesseramento configurato.</p> : null}
        </section>
        <details id="nuovo-tipo" className="card">
          <summary className="cursor-pointer list-none">
            <span className="panel-title">Nuovo tipo di tesseramento</span>
            <span className="mt-1 block text-sm text-nero/65">Aggiungi un tipo (es. Under 23, Sostenitore, Juniores).</span>
          </summary>
          <form action={adminSaveMembershipTypeAction} className="mt-5 grid gap-3 sm:grid-cols-[1fr_160px_auto]">
            <div>
              <label htmlFor="f-name" className="label">Nome *</label>
              <input id="f-name" name="name" required className="input" />
            </div>
            <div>
              <label htmlFor="f-default-fee" className="label">Quota €</label>
              <input id="f-default-fee" name="default_fee" className="input" placeholder="0,00" />
            </div>
            <div className="flex items-end">
              <SubmitButton variant="primary" className="w-full">Aggiungi</SubmitButton>
            </div>
          </form>
        </details>
      </div>
    </div>
  );
}

