import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, StatCard } from "@/components/ui";
import { requireStaffPage, hasPermission } from "@/lib/auth";
import { COLLECTIONS, countDocs, listAllDocs, where } from "@/lib/data";
import { certificateStatus, latestCertificateByMember, orderStage, paymentStatusLabel, upcomingBirthdays } from "@/lib/domain";
import { isOpenOrder } from "@/lib/clothing";
import { getSeasonSettings } from "@/lib/seasons-server";
import { ListToolbar } from "@/components/ListToolbar";
import { matches,param,sortRows } from "@/lib/list-filters";
import { euro, formatDate, formatDateTime, formatTime, fullName, getErrorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Dashboard gestione" };

export default async function AdminDashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const session = await requireStaffPage();
  const activeSeason = await getSeasonSettings();
  let loadError = "";
  let members: any[] = [];
  let certs: any[] = [];
  let memberships: any[] = [];
  let events: any[] = [];
  let orders: any[] = [];
  let queued = 0;
  let subscribers = 0;
  try {
    const [m, c, ms, ev, ord, q, subs] = await Promise.all([
      hasPermission(session, "members.read") ? listAllDocs(COLLECTIONS.members, [], null, 5000) : Promise.resolve([]),
      hasPermission(session, "certificates.verify") || hasPermission(session, "members.read") ? listAllDocs(COLLECTIONS.medicalCertificates, [], null, 5000) : Promise.resolve([]),
      hasPermission(session, "memberships.manage") || hasPermission(session, "members.read") ? listAllDocs(COLLECTIONS.memberships, [], null, 5000) : Promise.resolve([]),
      hasPermission(session, "events.manage") ? listAllDocs(COLLECTIONS.events, [], null, 1000) : Promise.resolve([]),
      hasPermission(session, "clothing.manage") ? listAllDocs(COLLECTIONS.clothingOrders, [], null, 2000) : Promise.resolve([]),
      hasPermission(session, "communications.send") ? countDocs(COLLECTIONS.messageDeliveries, [where("status", "==", "in_coda")]) : Promise.resolve(0),
      hasPermission(session, "mailing.manage") ? countDocs(COLLECTIONS.mailingSubscribers, [where("status", "==", "confermato")]) : Promise.resolve(0),
    ]);
    members = m;
    certs = c;
    memberships = ms;
    events = ev;
    orders = ord;
    queued = q;
    subscribers = subs;
  } catch (error) {
    loadError = getErrorMessage(error);
  }

  const activeMembers = members.filter((m) => m.status === "attivo");
    const latestCerts = latestCertificateByMember(certs);
  const expiring = activeMembers
    .map((m) => ({ member: m, cert: latestCerts[m.id] || null, status: certificateStatus(latestCerts[m.id] || null) }))
    .filter((x) => ["scaduto", "in_scadenza", "assente", "rifiutato"].includes(x.status.code))
    .sort((a, b) => (a.status.daysLeft ?? 999) - (b.status.daysLeft ?? 999));
  const year = activeSeason.activeYear;
  const unpaidMemberships = memberships.filter((m) => Number(m.seasonYear) === year && !["pagato", "esente"].includes(m.paymentStatus));
  const now = new Date().toISOString();
  const upcomingEvents = events
    .filter((e) => e.status === "published" && e.startAt && e.startAt >= now)
    .sort((a, b) => String(a.startAt).localeCompare(String(b.startAt)))
    .slice(0, 5);
  const openOrders = orders.filter((o) => isOpenOrder(o));
  const readyOrders = orders.filter((o) => orderStage(o.status) === "pronto_ritiro");
  const birthdays = upcomingBirthdays(activeMembers, 30).slice(0, 8);
  const pendingCerts = certs.filter((c) => c.reviewStatus === "in_attesa");
  const certExpiring30 = expiring.filter((x)=>x.status.code==="in_scadenza").length;
  const q=param(sp,"q"),sort=param(sp,"sort")||"scadenza",dir=param(sp,"dir")||"asc";
  const expiringFiltered=sortRows(expiring.filter(x=>matches(q,fullName(x.member),x.member.email,x.status.label)),sort,dir,(x:any,k:string)=>k==="nome"?fullName(x.member):x.status.daysLeft??9999,["scadenza","nome"],"scadenza");
  const eventsFiltered=upcomingEvents.filter((e:any)=>matches(q,e.title,e.locationName));
  const unpaidFiltered=unpaidMemberships.filter((m:any)=>matches(q,fullName(members.find((x:any)=>x.id===m.memberId)||{}),m.membershipTypeName));
  const membersById: Record<string, any> = {};
  for (const m of members) membersById[m.id] = m;

  return (
    <div>
      <PageHeader
        kicker="Regia del club"
        title="Dashboard."
        intro={`Uno sguardo d'insieme su soci, scadenze, ordini ed eventi. ${session.displayName ? `Ciao ${String(session.displayName).split(" ")[0]}.` : ""}`}
        actions={
          <>
            {hasPermission(session, "members.read") ? <Link href="/gestione/soci" className="btn-outline btn-sm">Soci</Link> : null}
            {hasPermission(session, "communications.send") ? <Link href="/gestione/comunicazioni" className="btn-primary btn-sm"><Icon name="send" /> Nuova comunicazione</Link> : null}
          </>
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">Errore nel caricamento dati: {loadError}</Notice> : null}
      {typeof sp.errore === "string" ? <Notice tone="error" className="mb-6">{sp.errore}</Notice> : null}

      <ListToolbar action="/gestione" q={q} placeholder="Cerca nelle liste dashboard…" total={expiring.length+upcomingEvents.length+unpaidMemberships.length} shown={expiringFiltered.length+eventsFiltered.length+unpaidFiltered.length} sort={sort} dir={dir} sortOptions={[{value:"scadenza",label:"Scadenza certificato"},{value:"nome",label:"Nome socio"}]} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Soci attivi" value={String(activeMembers.length)} hint={`${members.length} schede totali`} href={hasPermission(session, "members.read") ? "/gestione/soci" : undefined} />
        <StatCard label="Certificati in scadenza 30gg" value={String(certExpiring30)} hint={`${pendingCerts.length} da verificare · ${expiring.length} soci da controllare`} href={hasPermission(session, "certificates.verify") ? "/gestione/certificati" : undefined} />
        <StatCard label="Quote da incassare" value={String(unpaidMemberships.length)} hint={`Stagione ${year}`} href={hasPermission(session, "memberships.manage") ? "/gestione/tesseramenti" : undefined} />
        <StatCard label="Ordini in lavorazione" value={String(openOrders.length)} hint={`${readyOrders.length} pronti per il ritiro · ${queued} messaggi in coda · ${subscribers} iscritti mailing`} href={hasPermission(session, "clothing.manage") ? "/gestione/vestiario" : undefined} />
      </div>

      <section className="card mt-4" aria-label="KPI operativi"><h2 className="panel-title mb-4">KPI operativi</h2><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl bg-paper/60 p-4"><div className="eyebrow">Attivazione soci</div><div className="stat-value">{members.length?Math.round(activeMembers.length/members.length*100):0}%</div><p className="text-xs text-nero/65">{activeMembers.length}/{members.length} schede attive</p></div>
        <div className="rounded-xl bg-paper/60 p-4"><div className="eyebrow">Valore ordini aperti</div><div className="stat-value">{euro(openOrders.reduce((a,o)=>a+Number(o.totalCents||0),0))}</div><p className="text-xs text-nero/65">{openOrders.length} ordini · {readyOrders.length} pronti ritiro</p></div>
        <div className="rounded-xl bg-paper/60 p-4"><div className="eyebrow">Certificati ok</div><div className="stat-value">{activeMembers.length?Math.round((activeMembers.length-expiring.length)/activeMembers.length*100):0}%</div><p className="text-xs text-nero/65">{expiring.length} da controllare</p></div>
        <div className="rounded-xl bg-paper/60 p-4"><div className="eyebrow">Prossimi eventi</div><div className="stat-value">{upcomingEvents.length}</div><p className="text-xs text-nero/65">{queued} messaggi in coda · {subscribers} mailing</p></div>
      </div></section>

      <section className="card mt-8" aria-label="Mappa funzioni">
        <div className="mb-4 flex items-center justify-between gap-3"><h2 className="panel-title">Mappa funzioni</h2><Link href="/mappa" className="text-xs font-bold uppercase tracking-[0.1em] text-nero/65 hover:text-nero">Mappa pubblica</Link></div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Soci","/gestione/soci","members.read","Anagrafiche e schede"],["Certificati","/gestione/certificati","certificates.verify","Scadenze e verifica"],["MyACSI","/gestione/myacsi","myacsi.manage","Tessere e documenti"],["Tesseramenti","/gestione/tesseramenti","memberships.manage","Quote e stagioni"],
            ["Vestiario","/gestione/vestiario","clothing.manage","Catalogo, ordini, distributore"],["Eventi","/gestione/eventi","events.manage","Calendario, iscritti, check-in"],["Comunicazioni","/gestione/comunicazioni","communications.send","Email, Telegram, push"],["Contenuti","/gestione/contenuti","content.manage","News, pagine, sponsor"],
            ["Pagamenti","/gestione/pagamenti","payments.manage","Incassi, bilancio, ricevute"],["Utenti e ruoli","/gestione/utenti","users.manage","Ruoli multipli e permessi"],["Importa","/gestione/importa","import.manage","Soci, MyACSI, Excel"],["Impostazioni","/gestione/impostazioni","settings.manage","Club, email, Telegram, backup"],
          ].filter(([, , perm]) => hasPermission(session, perm as any)).map(([title,href,,text]) => (
            <Link key={href} href={href} className="rounded-xl border border-nero/10 bg-paper/60 px-4 py-3 transition hover:border-cyano hover:bg-cyano/[0.05]"><span className="font-display text-xl font-bold uppercase">{title}</span><span className="mt-1 block text-xs text-nero/70">{text}</span></Link>
          ))}
        </div>
      </section>

      <div className="mt-8 grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <section className="card">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="panel-title">Certificati da tenere d'occhio</h2>
            {hasPermission(session, "certificates.verify") ? <Link href="/gestione/certificati" className="text-xs font-bold uppercase tracking-[0.1em] text-nero/65 hover:text-nero">Apri sezione</Link> : null}
          </div>
          {expiringFiltered.length ? (
            <div className="table-wrap">
              <table className="table-pb">
                <thead>
                  <tr>
                    <th>Socio</th>
                    <th>Scadenza</th>
                    <th>Stato</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {expiringFiltered.slice(0, 20).map(({ member, cert, status }) => (
                    <tr key={member.id}>
                      <td>
                        <div className="font-semibold">{fullName(member)}</div>
                        <div className="text-xs text-nero/65">{member.email || "—"}</div>
                      </td>
                      <td className="whitespace-nowrap">{cert?.expiresOn ? formatDate(cert.expiresOn) : "—"}</td>
                      <td><Badge tone={status.tone}>{status.label}</Badge></td>
                      <td><Link href={`/gestione/soci/${member.id}`} className="btn-ghost btn-sm">Scheda <Icon name="arrow" /></Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="rounded-xl border border-cyano/20 bg-cyano/[0.06] px-4 py-4 text-sm text-cyano-dark">Tutti i soci attivi hanno un certificato in regola.</p>
          )}
        </section>

        <section className="card">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="panel-title">Compleanni in arrivo</h2>
            <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-nero/60">Prossimi 30 giorni</span>
          </div>
          {birthdays.length ? (
            <div className="space-y-2.5">
              {birthdays.map(({ member, date, days, turning }) => (
                <div key={member.id} className="flex items-center justify-between gap-3 rounded-xl border border-nero/10 bg-paper/60 px-4 py-2.5">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-cyano/10 font-display text-lg font-bold text-cyano-dark">{String(member.firstName || "?").charAt(0)}</div>
                    <div>
                      <div className="text-sm font-semibold">{fullName(member)}</div>
                      <div className="text-xs text-nero/65">{days === 0 ? "Oggi" : days === 1 ? "Domani" : formatDate(date)}{turning ? ` · ${turning} anni` : ""}</div>
                    </div>
                  </div>
                  <Icon name="calendar" className="text-cyano-dark" />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-nero/65">Nessun compleanno nei prossimi 30 giorni.</p>
          )}
        </section>
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-2">
        <section className="card">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="panel-title">Prossimi eventi</h2>
            {hasPermission(session, "events.manage") ? <Link href="/gestione/eventi" className="text-xs font-bold uppercase tracking-[0.1em] text-nero/65 hover:text-nero">Gestisci</Link> : null}
          </div>
          {eventsFiltered.length ? (
            <div className="space-y-2.5">
              {eventsFiltered.map((e) => (
                <Link key={e.id} href={`/gestione/eventi/${e.id}`} className="flex items-center justify-between gap-4 rounded-xl border border-nero/10 bg-paper/60 px-4 py-3 transition-colors hover:border-nero/30">
                  <div>
                    <div className="font-display text-xl font-bold uppercase leading-none tracking-tight">{e.title}</div>
                    <div className="mt-1 text-xs text-nero/65">{formatDate(e.startAt)} · {formatTime(e.startAt)}{e.locationName ? ` · ${e.locationName}` : ""}</div>
                  </div>
                  <Icon name="arrow" />
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-sm text-nero/65">Nessun evento pubblicato in programma.{hasPermission(session, "events.manage") ? <> <Link href="/gestione/eventi" className="font-semibold underline">Crea il primo evento</Link>.</> : null}</p>
          )}
        </section>

        <section className="card">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="panel-title">Quote e tesseramenti</h2>
            {hasPermission(session, "memberships.manage") ? <Link href="/gestione/tesseramenti" className="text-xs font-bold uppercase tracking-[0.1em] text-nero/65 hover:text-nero">Apri sezione</Link> : null}
          </div>
          {unpaidFiltered.length ? (
            <div className="space-y-2.5">
              {unpaidFiltered.slice(0, 20).map((ms) => (
                <div key={ms.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-nero/10 bg-paper/60 px-4 py-2.5">
                  <div>
                    <div className="text-sm font-semibold">{membersById[ms.memberId] ? fullName(membersById[ms.memberId]) : "Socio"}</div>
                    <div className="text-xs text-nero/65">{ms.seasonYear} · {ms.membershipTypeName || "Tesseramento"} · {(Number(ms.feeCents || 0) / 100).toFixed(2)} €</div>
                  </div>
                  <Badge tone={ms.paymentStatus === "parziale" ? "warn" : "danger"}>{paymentStatusLabel(ms.paymentStatus)}</Badge>
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-cyano/20 bg-cyano/[0.06] px-4 py-4 text-sm text-cyano-dark">Nessuna quota {year} in attesa di incasso.</p>
          )}
        </section>
      </div>
    </div>
  );
}

