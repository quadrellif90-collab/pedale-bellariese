import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon, PageHeader } from "@/components/ui";
import { PrintButton } from "@/components/client/PrintButton";
import { requireStaffPage } from "@/lib/auth";
import { getSiteSettings } from "@/lib/content";
import { COLLECTIONS, getDoc, listAllDocs, where } from "@/lib/firebase";
import { buildRegistrantsListRows } from "@/lib/registrants-list";
import { formatDateLong } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Lista iscritti" };

export default async function EventRegistrantsListPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireStaffPage("events.manage");
  const event = await getDoc(COLLECTIONS.events, id).catch(() => null);
  if (!event) notFound();

  const [registrations, members, settings] = await Promise.all([
    listAllDocs(COLLECTIONS.eventRegistrations, [where("eventId", "==", id)], null, 5000).catch(() => []),
    listAllDocs(COLLECTIONS.members, [], null, 5000).catch(() => []),
    getSiteSettings(),
  ]);

  const rows = buildRegistrantsListRows({ eventId: id, registrations, members });
  const clubName = settings.club_name || "Pedale Bellariese";
  const place = [event.locationName, event.address].map((v) => String(v || "").trim()).filter(Boolean).join(" · ");

  return (
    <div>
      <div className="no-print">
        <Link
          href={`/gestione/eventi/${event.id}`}
          className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
        >
          <Icon name="arrow" className="rotate-180" /> Evento
        </Link>
        <PageHeader
          kicker="Lista iscritti"
          title={event.title || "Evento"}
          intro="Iscritti confermati ordinati per cognome, con numero progressivo, pettorale e stato della quota. Il pettorale vuoto si compila a mano sulla carta, insieme alla firma della presenza."
          actions={
            <PrintButton className="btn-primary btn-sm">
              <Icon name="download" /> Stampa lista
            </PrintButton>
          }
        />
      </div>

      <article className="registrants-list" aria-label="Lista iscritti con i pettorali">
        <header className="registrants-list-header">
          <div className="registrants-list-club">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/loghi/pb-pixel.svg" alt="" aria-hidden="true" className="registrants-list-logo" />
            <div>
              <div className="registrants-list-club-name">{clubName}</div>
              <div className="registrants-list-kicker">Lista iscritti</div>
            </div>
          </div>
          <div className="registrants-list-count">
            <strong>{rows.length}</strong>
            iscritti confermati
          </div>
        </header>

        <div className="registrants-list-event">
          <div className="registrants-list-event-title">{event.title || "Evento"}</div>
          <div className="registrants-list-event-detail">
            {formatDateLong(event.startAt)}
            {place ? ` · ${place}` : ""}
          </div>
        </div>

        {rows.length ? (
          <div className="registrants-list-scroll">
            <table className="registrants-list-table">
              <thead>
                <tr>
                  <th className="registrants-list-col-number">N.</th>
                  <th className="registrants-list-col-bib">Pettorale</th>
                  <th>Socio</th>
                  <th>Email</th>
                  <th className="registrants-list-col-fee">Quota</th>
                  <th className="registrants-list-col-sign">Firma</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.registrationId || row.memberId || row.number}>
                    <td className="registrants-list-col-number">{row.number}</td>
                    <td className="registrants-list-col-bib">{row.bibNumber}</td>
                    <td><strong>{row.name}</strong></td>
                    <td>{row.email || "—"}</td>
                    <td className="registrants-list-col-fee">{row.feeLabel}</td>
                    <td className="registrants-list-col-sign" />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="registrants-list-empty">Nessun iscritto confermato per questo evento.</p>
        )}
      </article>
    </div>
  );
}
