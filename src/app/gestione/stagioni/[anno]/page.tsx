import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Icon, Notice, PageHeader, StatCard } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/firebase";
import {
  buildSeasonSummaries,
  seasonEvents,
  seasonMembers,
  seasonMemberships,
  seasonOrders,
  seasonStatusLabel,
} from "@/lib/seasons";
import { getSeasonSettings } from "@/lib/seasons-server";
import { membershipStatusLabel, orderStatusLabel, orderStatusTone, paymentStatusLabel } from "@/lib/domain";
import { effectiveMembershipPaymentStatus } from "@/lib/membership-installments";
import { euro, formatDate, formatDateTime, fullName, getErrorMessage, todayInRome } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Archivio stagione" };

const EVENT_STATUS_LABEL: Record<string, string> = {
  draft: "Bozza",
  published: "Pubblicato",
  cancelled: "Annullato",
};

export default async function SeasonArchivePage({ params }: { params: Promise<{ anno: string }> }) {
  const { anno } = await params;
  await requireStaffPage("settings.manage");
  const year = Number.parseInt(anno, 10);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) notFound();
  const seasonSettings = await getSeasonSettings();
  let members: any[] = [];
  let memberships: any[] = [];
  let events: any[] = [];
  let orders: any[] = [];
  let campaigns: any[] = [];
  let loadError = "";
  try {
    [members, memberships, events, orders, campaigns] = await Promise.all([
      listAllDocs(COLLECTIONS.members, [], null, 5000),
      listAllDocs(COLLECTIONS.memberships, [], null, 5000),
      listAllDocs(COLLECTIONS.events, [], null, 1000),
      listAllDocs(COLLECTIONS.clothingOrders, [], null, 2000),
      listAllDocs(COLLECTIONS.orderCampaigns, [], null, 500),
    ]);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const summaries = buildSeasonSummaries({
    activeYear: seasonSettings.activeYear,
    history: seasonSettings.seasons,
    memberships,
    events,
    orders,
    campaigns,
  });
  const summary = summaries.find((row) => row.year === year);
  if (!summary) notFound();

  const membersById: Record<string, any> = {};
  for (const member of members) if (member?.id) membersById[member.id] = member;
  const campaignsById: Record<string, any> = {};
  for (const campaign of campaigns) if (campaign?.id) campaignsById[campaign.id] = campaign;
  const today = todayInRome();
  const seasonMembershipRows = seasonMemberships(memberships, year).sort((a, b) =>
    fullName(membersById[a.memberId] || {}).localeCompare(fullName(membersById[b.memberId] || {}), "it"),
  );
  const seasonEventRows = seasonEvents(events, year);
  const seasonOrderRows = seasonOrders(orders, campaigns, year);
  const seasonMemberRows = seasonMembers(members, memberships, year).sort((a, b) =>
    fullName(a).localeCompare(fullName(b), "it"),
  );

  return (
    <div>
      <Link
        href="/gestione/stagioni"
        className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
      >
        <Icon name="arrow" className="rotate-180" /> Stagioni
      </Link>
      <PageHeader
        kicker={`Archivio stagione${summary.status === "attiva" ? " attiva" : summary.status === "chiusa" ? " chiusa" : ""}`}
        title={`Stagione ${year}.`}
        intro={
          summary.status === "attiva"
            ? "Stagione attiva del club: riepilogo dei dati registrati, in sola lettura."
            : summary.status === "chiusa"
              ? "Stagione chiusa e archiviata: riepilogo di fine stagione e dati in sola lettura."
              : "Stagione consultabile in sola lettura: i dati non vengono modificati da questa pagina."
        }
        actions={
          <Badge tone={summary.status === "attiva" ? "ok" : summary.status === "chiusa" ? "dark" : "neutral"}>
            {seasonStatusLabel(summary.status)}
          </Badge>
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">Errore nel caricamento dati: {loadError}</Notice> : null}
      <Notice tone="info" className="mb-6">
        Archivio in sola lettura: soci, tesseramenti, eventi e ordini della stagione {year} così come sono registrati.
      </Notice>

      {summary.closedAt ? (
        <section className="card mb-6">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="kicker mb-1">Chiusura stagione</div>
              <h2 className="panel-title">Riepilogo archiviato</h2>
              <p className="mt-1 text-sm text-nero/65">
                Stagione chiusa il {formatDateTime(summary.closedAt)}
                {summary.closedByName ? ` · ${summary.closedByName}` : ""}. Il riepilogo è salvato in settings/seasons.
              </p>
            </div>
            <Badge tone="dark">Chiusa</Badge>
          </div>
          {summary.closureSummary ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <StatCard label="Soci attivi" value={String(summary.closureSummary.membersActive)} hint="Alla chiusura della stagione" />
              <StatCard
                label="Tesseramenti pagati"
                value={String(summary.closureSummary.membershipsPaid)}
                hint="Pagati o esenti"
              />
              <StatCard
                label="Tesseramenti da pagare"
                value={String(summary.closureSummary.membershipsUnpaid)}
                hint="Ancora da incassare"
              />
              <StatCard label="Totale incassato" value={euro(summary.closureSummary.collectedCents)} hint="Prima nota della stagione" />
              <StatCard label="Eventi" value={String(summary.closureSummary.events)} hint="Con data nella stagione" />
              <StatCard label="Ordini" value={String(summary.closureSummary.orders)} hint="Di vestiario nella stagione" />
            </div>
          ) : (
            <p className="text-sm text-nero/65">Riepilogo di chiusura non disponibile.</p>
          )}
        </section>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Soci" value={String(summary.members)} hint={`Con tesseramento ${year}`} />
        <StatCard label="Tesseramenti" value={String(summary.memberships)} hint="Registrati nella stagione" />
        <StatCard label="Eventi" value={String(summary.events)} hint="Con data nella stagione" />
        <StatCard label="Ordini" value={String(summary.orders)} hint="Di vestiario nella stagione" />
      </div>

      <section className="card mt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Soci della stagione</h2>
          <Badge tone="neutral">{seasonMemberRows.length}</Badge>
        </div>
        {seasonMemberRows.length ? (
          <div className="flex flex-wrap gap-2">
            {seasonMemberRows.map((member) => (
              <span key={member.id} className="rounded-full border border-nero/15 bg-paper/60 px-3 py-1.5 text-xs font-semibold">
                {fullName(member)}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-sm text-nero/65">Nessun socio con tesseramento nella stagione {year}.</p>
        )}
      </section>

      <section className="card mt-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Tesseramenti</h2>
          <Badge tone="neutral">{seasonMembershipRows.length}</Badge>
        </div>
        {seasonMembershipRows.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr>
                  <th>Socio</th>
                  <th>Tipo</th>
                  <th>Stato</th>
                  <th>Pagamento</th>
                  <th>Quota</th>
                </tr>
              </thead>
              <tbody>
                {seasonMembershipRows.map((membership) => {
                  const member = membersById[membership.memberId];
                  const paymentStatus = effectiveMembershipPaymentStatus(membership, today);
                  return (
                    <tr key={membership.id}>
                      <td>
                        <div className="font-semibold">{member ? fullName(member) : "Socio non trovato"}</div>
                        <div className="text-xs text-nero/65">{member?.email || "—"}</div>
                      </td>
                      <td>{membership.membershipTypeName || "—"}{membership.federation ? ` · ${membership.federation}` : ""}</td>
                      <td><Badge tone={membership.status === "attiva" ? "ok" : "neutral"}>{membershipStatusLabel(membership.status)}</Badge></td>
                      <td><Badge tone={["pagato", "esente"].includes(paymentStatus) ? "ok" : paymentStatus === "parziale" ? "info" : "warn"}>{paymentStatusLabel(paymentStatus)}</Badge></td>
                      <td className="font-semibold">{euro(membership.feeCents)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-nero/65">Nessun tesseramento nella stagione {year}.</p>
        )}
      </section>

      <section className="card mt-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Eventi</h2>
          <Badge tone="neutral">{seasonEventRows.length}</Badge>
        </div>
        {seasonEventRows.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr>
                  <th>Evento</th>
                  <th>Data</th>
                  <th>Luogo</th>
                  <th>Stato</th>
                </tr>
              </thead>
              <tbody>
                {seasonEventRows.map((event) => {
                  const status = String(event.status || "draft");
                  return (
                    <tr key={event.id}>
                      <td className="font-semibold">{event.title || "Evento"}</td>
                      <td className="whitespace-nowrap text-nero/65">{formatDateTime(event.startAt)}</td>
                      <td>{event.locationName || "—"}</td>
                      <td><Badge tone={status === "published" ? "ok" : status === "cancelled" ? "danger" : "warn"}>{EVENT_STATUS_LABEL[status] || status}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-nero/65">Nessun evento nella stagione {year}.</p>
        )}
      </section>

      <section className="card mt-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Ordini di vestiario</h2>
          <Badge tone="neutral">{seasonOrderRows.length}</Badge>
        </div>
        {seasonOrderRows.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr>
                  <th>Ordine</th>
                  <th>Campagna</th>
                  <th>Socio</th>
                  <th>Inviato</th>
                  <th>Totale</th>
                  <th>Stato</th>
                  <th>Pagamento</th>
                </tr>
              </thead>
              <tbody>
                {seasonOrderRows.map((order) => {
                  const member = membersById[order.memberId];
                  const campaign = campaignsById[order.campaignId];
                  return (
                    <tr key={order.id}>
                      <td className="font-mono text-xs font-bold">{order.orderNumber || order.id.slice(0, 8)}</td>
                      <td>{campaign?.name || "—"}</td>
                      <td>{member ? fullName(member) : "Socio non trovato"}</td>
                      <td className="whitespace-nowrap text-nero/65">{order.submittedAt ? formatDate(order.submittedAt) : "—"}</td>
                      <td className="font-semibold">{euro(order.totalCents)}</td>
                      <td><Badge tone={orderStatusTone(order.status)}>{orderStatusLabel(order.status)}</Badge></td>
                      <td><Badge tone={["pagato", "esente"].includes(String(order.paymentStatus || "")) ? "ok" : "warn"}>{paymentStatusLabel(order.paymentStatus)}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-nero/65">Nessun ordine di vestiario nella stagione {year}.</p>
        )}
      </section>
    </div>
  );
}
