import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { hasPermission, requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/data";
import {
  GLOBAL_SEARCH_QUERY_MAX,
  buildGlobalSearchResults,
  normalizeSearchQuery,
  type GlobalSearchSectionKey,
} from "@/lib/global-search";
import { paymentReasonLabel } from "@/lib/exports";
import { registrationStatusLabel } from "@/lib/domain";
import { meetingMinutesTypeLabel } from "@/lib/meeting-minutes";
import { normalizeReimbursement, reimbursementStatusLabel } from "@/lib/reimbursements";
import { normalizeSupplier } from "@/lib/suppliers";
import { euro, formatDate, formatDateTime, fullName, getErrorMessage } from "@/lib/utils";
import { param, sortRows } from "@/lib/list-filters";
import { maskEmail, maskFiscalCode } from "@/lib/privacy-rbac";

export const dynamic = "force-dynamic";

export const metadata = { title: "Cerca nel gestionale" };

export default async function AdminGlobalSearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const session = await requireStaffPage("admin.access");
  const rawQuery = typeof sp.q === "string" ? sp.q.trim().slice(0, GLOBAL_SEARCH_QUERY_MAX) : "";
  const query = normalizeSearchQuery(rawQuery);
  const canMembers = hasPermission(session, "members.read");
  const canMemberships = hasPermission(session, "memberships.manage");
  const canEvents = hasPermission(session, "events.manage");
  const canOrders = hasPermission(session, "clothing.manage");
  const canPayments = hasPermission(session, "finance.manage");
  const canNews = hasPermission(session, "content.manage");
  const canCommunications = hasPermission(session, "communications.send");
  const needMembers = canMembers || canMemberships || canOrders || canPayments || canEvents;

  let members: any[] = [];
  let memberships: any[] = [];
  let events: any[] = [];
  let eventRegistrations: any[] = [];
  let orders: any[] = [];
  let payments: any[] = [];
  let expenses: any[] = [];
  let suppliers: any[] = [];
  let reimbursements: any[] = [];
  let news: any[] = [];
  let contactMessages: any[] = [];
  let meetingMinutes: any[] = [];
  let communications: any[] = [];
  let loadError = "";
  if (query) {
    try {
      [
        members,
        memberships,
        events,
        eventRegistrations,
        orders,
        payments,
        expenses,
        suppliers,
        reimbursements,
        news,
        contactMessages,
        meetingMinutes,
        communications,
      ] = await Promise.all([
        needMembers ? listAllDocs(COLLECTIONS.members, [], null, 5000) : Promise.resolve([]),
        canMemberships ? listAllDocs(COLLECTIONS.memberships, [], null, 5000) : Promise.resolve([]),
        canEvents ? listAllDocs(COLLECTIONS.events, [], null, 1000) : Promise.resolve([]),
        canEvents ? listAllDocs(COLLECTIONS.eventRegistrations, [], null, 5000) : Promise.resolve([]),
        canOrders ? listAllDocs(COLLECTIONS.clothingOrders, [], null, 2000) : Promise.resolve([]),
        canPayments ? listAllDocs(COLLECTIONS.payments, [], null, 5000) : Promise.resolve([]),
        canPayments ? listAllDocs(COLLECTIONS.expenses, [], null, 5000) : Promise.resolve([]),
        canPayments ? listAllDocs(COLLECTIONS.suppliers, [], null, 500) : Promise.resolve([]),
        canPayments ? listAllDocs(COLLECTIONS.reimbursements, [], null, 5000) : Promise.resolve([]),
        canNews ? listAllDocs(COLLECTIONS.newsPosts, [], null, 1000) : Promise.resolve([]),
        canNews ? listAllDocs(COLLECTIONS.contactMessages, [], null, 2000) : Promise.resolve([]),
        canMembers ? listAllDocs(COLLECTIONS.meetingMinutes, [], null, 1000) : Promise.resolve([]),
        canCommunications ? listAllDocs(COLLECTIONS.messages, [], null, 1000) : Promise.resolve([]),
      ]);
    } catch (error) {
      loadError = getErrorMessage(error);
    }
  }

  const membersById: Record<string, any> = {};
  for (const member of members) if (member?.id) membersById[String(member.id)] = member;
  const eventsById: Record<string, any> = {};
  for (const event of events) if (event?.id) eventsById[String(event.id)] = event;

  const results = buildGlobalSearchResults({
    query,
    permissions: session.permissions || [],
    isAdmin: session.isAdmin === true,
    members,
    memberships,
    events,
    eventRegistrations,
    orders,
    payments,
    expenses,
    suppliers,
    reimbursements,
    news,
    contactMessages,
    meetingMinutes,
    communications,
  });

  const tipo=param(sp,"tipo"),sort=param(sp,"sort")||"sezione",dir=param(sp,"dir")||"asc";
  const visibleSections=sortRows(results.sections.filter(s=>!tipo||s.key===tipo).map(s=>({...s,items:sortRows(s.items,sort,dir,(i,k)=>k==="data"?i.createdAt||i.startAt||i.date||"":i.title||i.name||fullName(i)||i.email||"",["sezione","titolo","data"],"titolo")})),sort,dir,(s,k)=>k==="risultati"?s.total:s.label,["sezione","titolo","data","risultati"],"sezione");
  const sectionHref = (key: GlobalSearchSectionKey, item: any): string => {
    if (key === "members") return `/gestione/soci/${encodeURIComponent(String(item.id))}`;
    if (key === "memberships") return "/gestione/tesseramenti";
    if (key === "events") return `/gestione/eventi/${encodeURIComponent(String(item.id))}`;
    if (key === "eventRegistrations") {
      const eventId = String(item.eventId ?? item.event_id ?? "").trim();
      return eventId ? `/gestione/eventi/${encodeURIComponent(eventId)}` : "/gestione/eventi";
    }
    if (key === "orders") {
      const memberId = String(item.memberId ?? item.member_id ?? "").trim();
      return memberId ? `/gestione/vestiario/ritiri/${encodeURIComponent(memberId)}` : "/gestione/vestiario";
    }
    if (key === "payments") return `/gestione/pagamenti/${encodeURIComponent(String(item.id))}/ricevuta`;
    if (key === "expenses") {
      const id = String(item.id || "").trim();
      return id ? `/gestione/spese?modifica=${encodeURIComponent(id)}` : "/gestione/spese";
    }
    if (key === "suppliers") {
      const id = String(item.id || "").trim();
      return id ? `/gestione/fornitori?modifica=${encodeURIComponent(id)}` : "/gestione/fornitori";
    }
    if (key === "reimbursements") {
      const id = String(item.id || "").trim();
      return id ? `/gestione/rimborsi?modifica=${encodeURIComponent(id)}` : "/gestione/rimborsi";
    }
    if (key === "contactMessages") return `/gestione/messaggi?testo=${encodeURIComponent(rawQuery)}`;
    if (key === "meetingMinutes") return `/gestione/verbali/${encodeURIComponent(String(item.id))}`;
    if (key === "communications") return "/gestione/comunicazioni";
    return `/gestione/contenuti/news/${encodeURIComponent(String(item.id))}`;
  };

  const renderRow = (key: GlobalSearchSectionKey, item: any) => {
    const href = sectionHref(key, item);
    let title = "";
    let subtitle = "";
    if (key === "members") {
      title = fullName(item);
      subtitle = [maskEmail(item.email), maskFiscalCode(item.fiscalCode || item.fiscal_code)].filter(Boolean).join(" · ");
    } else if (key === "memberships") {
      const member = membersById[String(item.memberId ?? item.member_id ?? "")];
      const cardNumber = item.cardNumber ?? item.card_number ?? "";
      title = `${item.seasonYear ?? item.season_year ?? "—"} · ${item.membershipTypeName ?? item.membership_type_name ?? "Tesseramento"}`;
      subtitle = [member ? fullName(member) : "", cardNumber ? `Tessera ${cardNumber}` : ""]
        .filter(Boolean)
        .join(" · ");
    } else if (key === "events") {
      title = String(item.title || "Evento");
      const place = [item.locationName, item.address].filter(Boolean).join(" — ");
      subtitle = [item.startAt ? formatDateTime(item.startAt) : "", place].filter(Boolean).join(" · ");
    } else if (key === "eventRegistrations") {
      const event = eventsById[String(item.eventId ?? item.event_id ?? "")];
      const member = membersById[String(item.memberId ?? item.member_id ?? "")];
      title = String(event?.title || item.eventTitle || "Iscrizione evento");
      subtitle = [
        member ? fullName(member) : String(item.memberName || ""),
        registrationStatusLabel(item.status),
        item.registeredAt || item.createdAt ? formatDateTime(item.registeredAt || item.createdAt) : "",
      ]
        .filter(Boolean)
        .join(" · ");
    } else if (key === "orders") {
      const member = membersById[String(item.memberId || "")];
      title = String(item.orderNumber || item.order_number || "Ordine");
      subtitle = [
        member ? fullName(member) : "",
        item.submittedAt ? formatDate(item.submittedAt) : "",
        euro(item.totalCents),
      ]
        .filter(Boolean)
        .join(" · ");
    } else if (key === "payments") {
      title = paymentReasonLabel(item);
      subtitle = [
        item.receiptNo ? `Ricevuta ${item.receiptNo}` : "",
        item.paidOn ? formatDate(item.paidOn) : "",
        euro(item.amountCents),
      ]
        .filter(Boolean)
        .join(" · ");
    } else if (key === "expenses") {
      title = String(item.description || "Spesa");
      const documentNumber = item.documentNumber || item.document_number || "";
      subtitle = [
        item.supplier ? String(item.supplier) : "",
        documentNumber ? `Doc. ${documentNumber}` : "",
        item.date ? formatDate(item.date) : "",
        item.amountCents !== undefined && item.amountCents !== null ? euro(item.amountCents) : "",
      ]
        .filter(Boolean)
        .join(" · ");
    } else if (key === "suppliers") {
      const supplier = normalizeSupplier(item);
      title = supplier.name || "Fornitore";
      subtitle = [supplier.contactName, supplier.taxId].filter(Boolean).join(" · ");
    } else if (key === "reimbursements") {
      const reimbursement = normalizeReimbursement(item);
      const member = membersById[String(reimbursement.memberId || "")];
      title = reimbursement.memberName || (member ? fullName(member) : "") || "Rimborso";
      subtitle = [
        reimbursement.description,
        reimbursement.method,
        reimbursement.date ? formatDate(reimbursement.date) : "",
        euro(reimbursement.amountCents),
        reimbursementStatusLabel(reimbursement.status),
      ]
        .filter(Boolean)
        .join(" · ");
    } else if (key === "meetingMinutes") {
      title = String(item.title ?? item.titolo ?? "Verbale");
      subtitle = [meetingMinutesTypeLabel(item.type ?? item.tipo), item.date ? formatDate(item.date) : ""]
        .filter(Boolean)
        .join(" · ");
    } else if (key === "communications") {
      title = String(item.title || item.subject || "Comunicazione");
      subtitle = [
        item.subject && item.subject !== item.title ? String(item.subject) : "",
        item.status ? String(item.status) : "",
        item.sentAt || item.scheduledAt || item.createdAt
          ? formatDateTime(item.sentAt || item.scheduledAt || item.createdAt)
          : "",
      ]
        .filter(Boolean)
        .join(" · ");
    } else if (key === "contactMessages") {
      const status = item.status === "letto" ? "Letto" : item.status === "archiviato" ? "Archiviato" : "Nuovo";
      title = String(item.subject || "Messaggio dal sito");
      subtitle = [
        item.name ? String(item.name) : "",
        item.email ? String(item.email) : "",
        status,
        item.createdAt ? formatDateTime(item.createdAt) : "",
      ]
        .filter(Boolean)
        .join(" · ");
    } else {
      title = String(item.title || "News");
      subtitle = [
        item.status === "published" ? "Pubblicata" : "Bozza",
        item.publishedAt || item.createdAt ? formatDate(item.publishedAt || item.createdAt) : "",
      ]
        .filter(Boolean)
        .join(" · ");
    }
    return (
      <li key={`${key}-${item.id}`}>
        <Link
          href={href}
          className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-nero/10 bg-paper/60 px-4 py-3 transition-colors hover:border-nero/30"
        >
          <span className="min-w-0">
            <span className="block break-words font-semibold">{title || "—"}</span>
            {subtitle ? <span className="mt-0.5 block break-words text-xs text-nero/65">{subtitle}</span> : null}
          </span>
          <Icon name="arrow" className="h-4 w-4 shrink-0 text-nero/45" />
        </Link>
      </li>
    );
  };

  return (
    <div>
      <PageHeader
        kicker="Ricerca"
        title="Cerca nel gestionale."
        intro="Cerca in un unico posto soci, tesseramenti, eventi, iscrizioni eventi, ordini, pagamenti, spese, fornitori, rimborsi, news, messaggi dal sito, verbali e comunicazioni. I risultati rispettano i permessi del tuo ruolo."
      />
      {loadError ? <Notice tone="error" className="mb-6">Errore nel caricamento dati: {loadError}</Notice> : null}

      <form method="get" action="/gestione/cerca" role="search" className="card mb-6 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <label htmlFor="global-search-q" className="label">Cerca nel gestionale</label>
          <input
            id="global-search-q"
            name="q"
            type="search"
            defaultValue={rawQuery}
            maxLength={GLOBAL_SEARCH_QUERY_MAX}
            placeholder="Nome, codice fiscale, luogo, ricevuta, titolo, descrizione, fornitore, tessera…"
            className="input"
          />
        </div>
        <div><label htmlFor="global-search-tipo" className="label">Tipo</label><select id="global-search-tipo" name="tipo" defaultValue={tipo} className="select"><option value="">Tutti</option>{results.sections.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}</select></div>
        <div><label htmlFor="global-search-sort" className="label">Ordina per</label><select id="global-search-sort" name="sort" defaultValue={sort} className="select"><option value="sezione">Sezione</option><option value="titolo">Titolo / nome</option><option value="data">Data</option><option value="risultati">Numero risultati</option></select></div>
        <div><label htmlFor="global-search-dir" className="label">Direzione</label><select id="global-search-dir" name="dir" defaultValue={dir} className="select"><option value="asc">Crescente ↑</option><option value="desc">Decrescente ↓</option></select></div>
        <SubmitButton variant="primary" className="shrink-0">
          <Icon name="search" /> Cerca
        </SubmitButton>
      </form>

      {query ? (
        results.total > 0 ? (
          <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-nero/65">
                Risultati per «{query}»: <strong className="text-nero">{results.total}</strong>
              </p>
              <Badge tone="neutral">{results.total} risultati</Badge>
            </div>
            <div className="space-y-4">
              {visibleSections.map((section) => (
                <section key={section.key} className="card">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="panel-title">{section.label}</h2>
                    <Badge tone="neutral">{section.total}</Badge>
                  </div>
                  <ul className="space-y-2">{section.items.map((item) => renderRow(section.key, item))}</ul>
                  {section.items.length < section.total ? (
                    <p className="mt-3 text-xs text-nero/60">
                      Mostrati i primi {section.items.length} di {section.total} risultati.
                    </p>
                  ) : null}
                </section>
              ))}
            </div>
          </>
        ) : (
          <div className="card text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-nero/[0.06] text-nero/65">
              <Icon name="search" className="h-5 w-5" />
            </div>
            <h2 className="panel-title">Nessun risultato</h2>
            <p className="mt-1 text-sm text-nero/65">Nessun risultato per «{query}». Prova con un altro termine.</p>
          </div>
        )
      ) : (
        <div className="card text-center">
          <h2 className="panel-title">Cosa vuoi cercare?</h2>
          <p className="mt-1 text-sm text-nero/65">
            Inserisci un termine nella barra qui sopra oppure nel campo di ricerca in alto nel gestionale.
          </p>
        </div>
      )}
    </div>
  );
}
