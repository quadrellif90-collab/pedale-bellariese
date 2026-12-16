import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, StatCard } from "@/components/ui";
import { requireStaffPage, hasPermission } from "@/lib/auth";
import { listAllRows } from "@/lib/appwrite/server";
import { membershipStatusLabel, paymentStatusLabel } from "@/lib/domain";
import { adminRecordPaymentAction, adminSaveMembershipTypeAction } from "@/app/actions";
import { euro, formatDate, fullName, getErrorMessage, todayInRome } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Tesseramenti" };

export default async function MembershipsAdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const session = await requireStaffPage("memberships.manage");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const canPay = hasPermission(session, "payments.manage");
  let memberships: any[] = [];
  let members: any[] = [];
  let types: any[] = [];
  let loadError = "";
  try {
    [memberships, members, types] = await Promise.all([
      listAllRows("memberships", [], 5000),
      listAllRows("members", [], 5000),
      listAllRows("membership_types", [], 100),
    ]);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const membersById: Record<string, any> = {};
  for (const m of members) membersById[m.$id] = m;
  memberships.sort((a, b) => Number(b.season_year || 0) - Number(a.season_year || 0));
  const year = Number(todayInRome().slice(0, 4));
  const current = memberships.filter((m) => Number(m.season_year) === year);
  const active = current.filter((m) => m.status === "attiva");
  const paid = current.filter((m) => m.payment_status === "pagato" || m.payment_status === "esente");
  const due = current.filter((m) => m.payment_status !== "pagato" && m.payment_status !== "esente");
  const totalDue = due.reduce((sum, m) => sum + Number(m.fee_cents || 0), 0);
  const unpaidMembers = members.filter((m) => m.status === "attivo" && !current.some((ms) => ms.member_id === m.$id));

  return (
    <div>
      <PageHeader
        kicker="Tessere e quote"
        title="Tesseramenti."
        intro="Gestisci tesseramenti associativi e federali, quote e incassi registrati manualmente. Le scadenze vengono ricordate automaticamente ai soci."
        actions={
          <>
            <Link href="/gestione/soci" className="btn-outline btn-sm">Soci</Link>
            <a href="#nuovo-tipo" className="btn-primary btn-sm"><Icon name="plus" /> Nuovo tipo</a>
          </>
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok === "pagamento" ? <Notice tone="ok" className="mb-6">Pagamento registrato e stato aggiornato.</Notice> : null}
      {ok === "tipo" ? <Notice tone="ok" className="mb-6">Nuovo tipo di tesseramento aggiunto.</Notice> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={`Tesseramenti ${year}`} value={String(current.length)} hint={`${active.length} attivi`} />
        <StatCard label="Quote incassate" value={String(paid.length)} hint={`su ${current.length} tesseramenti`} />
        <StatCard label="Quote da incassare" value={String(due.length)} hint={`${euro(totalDue)} attesi`} />
        <StatCard label="Soci attivi senza tessera" value={String(unpaidMembers.length)} hint="Da verificare con la segreteria" />
      </div>

      <div className="card mt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Elenco tesseramenti</h2>
          <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/40">{memberships.length} registrazioni</span>
        </div>
        {memberships.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr>
                  <th>Socio</th>
                  <th>Stagione / tipo</th>
                  <th>ValiditÃ </th>
                  <th>Quota</th>
                  <th>Stato</th>
                  <th>Pagamento</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {memberships.slice(0, 300).map((ms) => {
                  const member = membersById[ms.member_id];
                  const unpaid = !["pagato", "esente"].includes(ms.payment_status);
                  return (
                    <tr key={ms.$id}>
                      <td>
                        {member ? (
                          <Link href={`/gestione/soci/${member.$id}`} className="font-semibold hover:text-nero">{fullName(member)}</Link>
                        ) : (
                          <span className="text-nero/45">Socio non trovato</span>
                        )}
                        <div className="text-xs text-nero/45">{member?.email || "â€”"}</div>
                      </td>
                      <td>
                        <div className="font-semibold">{ms.season_year}</div>
                        <div className="text-xs text-nero/45">{ms.membership_type_name || "â€”"}{ms.federation ? ` Â· ${ms.federation}` : ""}{ms.card_number ? ` Â· ${ms.card_number}` : ""}</div>
                      </td>
                      <td className="whitespace-nowrap text-xs text-nero/60">{formatDate(ms.valid_from)} â†’ {formatDate(ms.valid_until)}</td>
                      <td className="font-semibold">{euro(ms.fee_cents)}</td>
                      <td><Badge tone={ms.status === "attiva" ? "ok" : "neutral"}>{membershipStatusLabel(ms.status)}</Badge></td>
                      <td>
                        <Badge tone={unpaid ? "warn" : "ok"}>{paymentStatusLabel(ms.payment_status)}</Badge>
                        {ms.paid_on ? <div className="mt-1 text-[11px] text-nero/45">{formatDate(ms.paid_on)}{ms.payment_method ? ` Â· ${ms.payment_method}` : ""}</div> : null}
                      </td>
                      <td>
                        {canPay && unpaid ? (
                          <details>
                            <summary className="btn-dark btn-sm cursor-pointer list-none">Incassa</summary>
                            <div className="mt-2 w-[300px] rounded-2xl border border-nero/10 bg-cream p-4 shadow-lg">
                              <form action={adminRecordPaymentAction} className="grid gap-3">
                                <input type="hidden" name="member_id" value={ms.member_id} />
                                <input type="hidden" name="target_type" value="membership" />
                                <input type="hidden" name="target_id" value={ms.$id} />
                                <input type="hidden" name="back" value="/gestione/tesseramenti" />
                                <div className="grid grid-cols-2 gap-3">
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
                                <div>
                                  <label className="label">Riferimento</label>
                                  <input name="reference" className="input" placeholder="CRO, noteâ€¦" />
                                </div>
                                <label className="flex items-center gap-2 text-xs font-semibold"><input type="checkbox" name="mark_paid" defaultChecked className="checkbox" /> Segna come pagato</label>
                                <button type="submit" className="btn-primary btn-sm w-full">Registra incasso</button>
                              </form>
                            </div>
                          </details>
                        ) : (
                          <span className="text-xs text-nero/35">â€”</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {memberships.length > 300 ? <p className="mt-3 text-xs text-nero/45">Mostrati i primi 300 tesseramenti.</p> : null}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-nero/20 bg-paper/60 px-5 py-10 text-center text-sm text-nero/55">
            Nessun tesseramento registrato. Apri la scheda di un socio per aggiungerne uno.
          </div>
        )}
      </div>

      {unpaidMembers.length ? (
        <section className="card mt-6">
          <h2 className="panel-title mb-3">Soci attivi senza tesseramento {year}</h2>
          <div className="flex flex-wrap gap-2">
            {unpaidMembers.map((m) => (
              <Link key={m.$id} href={`/gestione/soci/${m.$id}`} className="rounded-full border border-nero/15 px-3 py-1.5 text-xs font-semibold hover:border-nero/40">{fullName(m)}</Link>
            ))}
          </div>
        </section>
      ) : null}

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <section className="card">
          <h2 className="panel-title mb-4">Tipi di tesseramento</h2>
          <div className="flex flex-wrap gap-2">
            {types.map((t) => (
              <div key={t.$id} className="rounded-xl border border-nero/10 bg-paper/60 px-4 py-2.5 text-sm">
                <span className="font-semibold">{t.name}</span>
                <span className="ml-2 text-xs text-nero/45">{euro(t.default_fee_cents)}{t.active === false ? " Â· disattivo" : ""}</span>
              </div>
            ))}
          </div>
        </section>
        <details id="nuovo-tipo" className="card">
          <summary className="cursor-pointer list-none">
            <span className="panel-title">Nuovo tipo di tesseramento</span>
            <span className="mt-1 block text-sm text-nero/55">Aggiungi un tipo (es. Under 23, Sostenitore, Juniores).</span>
          </summary>
          <form action={adminSaveMembershipTypeAction} className="mt-5 grid gap-3 sm:grid-cols-[1fr_160px_auto]">
            <div>
              <label className="label">Nome *</label>
              <input name="name" required className="input" />
            </div>
            <div>
              <label className="label">Quota â‚¬</label>
              <input name="default_fee" className="input" placeholder="0,00" />
            </div>
            <div className="flex items-end">
              <button type="submit" className="btn-primary w-full">Aggiungi</button>
            </div>
          </form>
        </details>
      </div>
    </div>
  );
}

