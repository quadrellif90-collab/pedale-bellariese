import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, StatCard } from "@/components/ui";
import { requireMemberPage } from "@/lib/auth";
import {
  getMemberCertificates,
  getMemberMemberships,
  getMyNotifications,
  getPublishedEvents,
  getSiteSettings,
} from "@/lib/content";
import { certificateStatus, eventRegistrationState, membershipStatusLabel, paymentStatusLabel } from "@/lib/domain";
import { safeListRows } from "@/lib/appwrite/server";
import { Query } from "node-appwrite";
import { euro, formatDate, formatDateTime, fullName } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Area soci" };

export default async function AreaHomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const session = await requireMemberPage();
  const member = session.member;
  const [certs, memberships, notifications, events, settings, orders] = await Promise.all([
    getMemberCertificates(member.$id),
    getMemberMemberships(member.$id),
    getMyNotifications(session.user.$id, 4),
    getPublishedEvents(50),
    getSiteSettings(),
    safeListRows("clothing_orders", [Query.equal("member_id", [member.$id])], 100),
  ]);
  const latestCert = certs[0] || null;
  const certState = certificateStatus(latestCert);
  const currentYear = Number(new Date().toLocaleString("en-CA", { timeZone: "Europe/Rome", year: "numeric" }).slice(0, 4));
  const membership = memberships.find((m) => Number(m.season_year) === currentYear) || memberships[0] || null;
  const now = new Date().toISOString();
  const nextEvents = events.filter((e) => e.start_at && e.start_at >= now).slice(0, 3);
  const openOrders = orders.filter((o) => !["annullata", "consegnata"].includes(o.status));
  const unread = notifications.filter((n) => !n.read_at).length;
  const todos: Array<{ text: string; href: string; cta: string }> = [];
  if (!latestCert || ["assente", "scaduto", "rifiutato", "in_scadenza", "in_attesa"].includes(certState.code)) {
    todos.push({
      text: !latestCert ? "Non hai ancora caricato un certificato medico." : `Certificato medico: ${certState.label.toLowerCase()}.`,
      href: "/area/certificati",
      cta: "Gestisci certificato",
    });
  }
  if (!membership) {
    todos.push({ text: "Nessun tesseramento registrato per quest'anno.", href: "/area/tesseramento", cta: "Vedi tesseramento" });
  } else if (membership.payment_status !== "pagato" && membership.payment_status !== "esente") {
    todos.push({ text: `Tesseramento ${membership.season_year}: quota ${paymentStatusLabel(membership.payment_status).toLowerCase()}.`, href: "/area/tesseramento", cta: "Dettagli quota" });
  }

  return (
    <div>
      <PageHeader
        kicker={`Ciao, ${member.first_name || "socio"}`}
        title="La tua area soci."
        intro="Tutto quello che serve per essere in regola e pronto a pedalare con il Pedale Bellariese."
        actions={<Badge tone={session.member.status === "attivo" ? "ok" : "warn"}>{session.member.status === "attivo" ? "Socio attivo" : session.member.status}</Badge>}
      />
      {sp.ok === "registrato" ? <Notice tone="ok" className="mb-6">Registrazione completata! Abbiamo inviato una email di verifica. La segreteria approverÃ  la tua scheda a breve.</Notice> : null}
      {sp.ok === "email-verificata" ? <Notice tone="ok" className="mb-6">Email verificata. Grazie!</Notice> : null}
      {sp.ok === "verifica-inviata" ? <Notice tone="ok" className="mb-6">Email di verifica inviata: controlla la casella di posta.</Notice> : null}
      {typeof sp.errore === "string" ? <Notice tone="error" className="mb-6">{sp.errore}</Notice> : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Certificato medico" value={latestCert ? (certState.code === "valido" ? "OK" : certState.code === "scaduto" ? "Scaduto" : certState.label.split(" ")[0]) : "â€”"} hint={latestCert?.expires_on ? `Scadenza ${formatDate(latestCert.expires_on)}` : "Nessun certificato caricato"} href="/area/certificati" />
        <StatCard label="Tesseramento" value={membership ? membershipStatusLabel(membership.status) : "â€”"} hint={membership ? `${membership.season_year} Â· ${paymentStatusLabel(membership.payment_status)}` : "Nessun tesseramento"} href="/area/tesseramento" />
        <StatCard label="Ordini in corso" value={String(openOrders.length)} hint={openOrders[0] ? `Ultimo: ${openOrders[0].order_number || "ordine"}` : "Nessun ordine aperto"} href="/area/vestiario" />
        <StatCard label="Notifiche non lette" value={String(unread)} hint="Comunicazioni e avvisi del club" href="/area/comunicazioni" />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="card">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="panel-title">Da fare ora</h2>
            <Icon name="check" className="text-cyano" />
          </div>
          {todos.length ? (
            <div className="space-y-3">
              {todos.map((t) => (
                <div key={t.href + t.text} className="flex flex-col gap-3 rounded-xl border border-nero/10 bg-paper/70 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3 text-sm text-nero/75">
                    <Icon name="alert" className="mt-0.5 text-cyano" />
                    <span>{t.text}</span>
                  </div>
                  <Link href={t.href} className="btn-outline btn-sm shrink-0">{t.cta}</Link>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex items-start gap-3 rounded-xl border border-cyano/20 bg-cyano/[0.06] p-4 text-sm text-cyano">
              <Icon name="check" className="mt-0.5" />
              <span>Sei in regola: certificato valido e tesseramento in ordine. Ci vediamo in strada!</span>
            </div>
          )}
          <div className="mt-5 grid gap-3 border-t border-nero/10 pt-5 sm:grid-cols-2">
            <Link href="/area/profilo" className="flex items-center justify-between rounded-xl border border-nero/10 px-4 py-3 text-sm font-semibold hover:border-nero/30">
              Aggiorna anagrafica <Icon name="arrow" />
            </Link>
            <Link href="/area/eventi" className="flex items-center justify-between rounded-xl border border-nero/10 px-4 py-3 text-sm font-semibold hover:border-nero/30">
              Iscriviti a un evento <Icon name="arrow" />
            </Link>
          </div>
        </section>

        <section className="card">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="panel-title">Prossimi appuntamenti</h2>
            <Link href="/eventi" className="text-xs font-bold uppercase tracking-[0.1em] text-nero/50 hover:text-nero">Calendario</Link>
          </div>
          {nextEvents.length ? (
            <div className="space-y-3">
              {nextEvents.map((e) => (
                <Link key={e.$id} href={`/eventi/${e.slug || e.$id}`} className="block rounded-xl border border-nero/10 bg-paper/70 p-4 transition-colors hover:border-nero/30">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="info">{e.type || "evento"}</Badge>
                    {eventRegistrationState(e).open ? <Badge tone="ok">Iscrizioni aperte</Badge> : null}
                  </div>
                  <div className="mt-2 font-display text-xl font-bold uppercase leading-none tracking-tight">{e.title}</div>
                  <div className="mt-1.5 text-xs text-nero/55">{formatDateTime(e.start_at)}{e.location_name ? ` Â· ${e.location_name}` : ""}{Number(e.fee_cents || 0) > 0 ? ` Â· ${euro(e.fee_cents)}` : ""}</div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-sm leading-relaxed text-nero/55">Nessun evento in calendario al momento. Tieni d&apos;occhio le comunicazioni del club.</p>
          )}
        </section>
      </div>

      <section className="mt-8">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="panel-title">Ultime comunicazioni</h2>
          <Link href="/area/comunicazioni" className="btn-outline btn-sm">Vedi tutte</Link>
        </div>
        {notifications.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {notifications.map((n) => (
              <div key={n.$id} className={`card-flat ${n.read_at ? "" : "border-l-4 border-l-signal"}`}>
                <div className="flex items-center justify-between gap-3">
                  <div className="font-display text-xl font-bold uppercase leading-none tracking-tight">{n.title}</div>
                  {!n.read_at ? <Badge tone="danger">Nuova</Badge> : null}
                </div>
                <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-nero/65">{n.body}</p>
                <div className="mt-3 text-xs text-nero/45">{formatDateTime(n.created_at)}</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-nero/20 bg-cream/60 px-6 py-8 text-center text-sm text-nero/55">
            Nessuna comunicazione recente. Gli avvisi del club arriveranno qui e, se attivi i canali, via email, Telegram o push.
          </div>
        )}
      </section>
    </div>
  );
}

