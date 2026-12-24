import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon, PageHeader } from "@/components/ui";
import { PrintButton } from "@/components/client/PrintButton";
import { requireStaffPage } from "@/lib/auth";
import { getSiteSettings } from "@/lib/content";
import { romeDay } from "@/lib/checkin";
import { COLLECTIONS, getDoc, listAllDocs, where } from "@/lib/firebase";
import { buildEmergencySheetRows } from "@/lib/emergency-sheet";
import { formatDate, formatDateLong } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Foglio di emergenza" };

export default async function EventEmergencySheetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireStaffPage("events.manage");
  const event = await getDoc(COLLECTIONS.events, id).catch(() => null);
  if (!event) notFound();

  const [registrations, members, certificates, memberships, settings] = await Promise.all([
    listAllDocs(COLLECTIONS.eventRegistrations, [where("eventId", "==", id)], null, 5000).catch(() => []),
    listAllDocs(COLLECTIONS.members, [], null, 5000).catch(() => []),
    listAllDocs(COLLECTIONS.medicalCertificates, [], null, 5000).catch(() => []),
    listAllDocs(COLLECTIONS.memberships, [], null, 5000).catch(() => []),
    getSiteSettings(),
  ]);

  const rows = buildEmergencySheetRows({
    eventId: id,
    eventDay: romeDay(event.startAt),
    registrations,
    members,
    certificates,
    memberships,
  });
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
          kicker="Foglio di emergenza"
          title={event.title || "Evento"}
          intro="Iscritti confermati con data di nascita, telefoni, contatto di emergenza, stato del certificato e quota. Una riga per iscritto, ordinata per cognome; il foglio si stampa in bianco e nero."
          actions={
            <PrintButton className="btn-primary btn-sm">
              <Icon name="download" /> Stampa foglio
            </PrintButton>
          }
        />
      </div>

      <article className="emergency-sheet" aria-label="Foglio di emergenza degli iscritti confermati">
        <header className="emergency-sheet-header">
          <div>
            <div className="emergency-sheet-club">{clubName}</div>
            <h1 className="emergency-sheet-title">Foglio di emergenza</h1>
            <div className="emergency-sheet-event">{event.title || "Evento"}</div>
            <div className="emergency-sheet-detail">
              {formatDateLong(event.startAt)}
              {place ? ` · ${place}` : ""}
            </div>
          </div>
          <div className="emergency-sheet-count">
            <strong>{rows.length}</strong>
            iscritti confermati
          </div>
        </header>

        {rows.length ? (
          <div className="emergency-sheet-scroll">
            <table className="emergency-sheet-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Socio</th>
                  <th>Data di nascita</th>
                  <th>Telefono socio</th>
                  <th>Telefono tutore (minorenni)</th>
                  <th>Contatto di emergenza</th>
                  <th>Certificato</th>
                  <th>Quota</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={row.memberId || row.registrationId || index}>
                    <td>{index + 1}</td>
                    <td><strong>{row.name}</strong></td>
                    <td>
                      {row.birthDate ? formatDate(row.birthDate) : "—"}
                      {row.minor ? <span className="emergency-sheet-minor">Minorenne</span> : null}
                    </td>
                    <td className="emergency-sheet-nowrap">{row.phone || "—"}</td>
                    <td className="emergency-sheet-nowrap">{row.guardianPhone || "—"}</td>
                    <td>{row.emergencyContact || "—"}</td>
                    <td>{row.certificateLabel}</td>
                    <td>{row.feeLabel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="emergency-sheet-empty">Nessun iscritto confermato per questo evento.</p>
        )}
      </article>
    </div>
  );
}
