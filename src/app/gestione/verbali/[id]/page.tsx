import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon, Notice, PageHeader } from "@/components/ui";
import { PrintButton } from "@/components/client/PrintButton";
import { hasPermission, requireStaffPage } from "@/lib/auth";
import { getSiteSettings } from "@/lib/content";
import { COLLECTIONS, getDoc } from "@/lib/firebase";
import { buildMeetingMinutesSheet } from "@/lib/meeting-minutes";
import { todayInRome } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Verbale" };

export default async function MeetingMinutePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const session = await requireStaffPage("members.read");
  const canWrite = hasPermission(session, "members.write");
  const [minute, settings] = await Promise.all([
    getDoc(COLLECTIONS.meetingMinutes, id).catch(() => null),
    getSiteSettings(),
  ]);
  if (!minute) notFound();
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const sheet = buildMeetingMinutesSheet({ minute, settings, today: todayInRome() });

  return (
    <div>
      <div className="no-print">
        <Link
          href="/gestione/verbali"
          className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
        >
          <Icon name="arrow" className="rotate-180" /> Verbali
        </Link>
        <PageHeader
          kicker="Verbale"
          title={sheet.title}
          intro={`${sheet.typeLabel}${sheet.dateLabel ? ` · ${sheet.dateLabel}` : ""}${sheet.place ? ` · ${sheet.place}` : ""}`}
          actions={
            <>
              {canWrite ? (
                <Link href={`/gestione/verbali/${minute.id}/modifica`} className="btn-outline btn-sm">
                  <Icon name="edit" /> Modifica
                </Link>
              ) : null}
              <PrintButton className="btn-primary btn-sm">
                <Icon name="download" /> Stampa verbale
              </PrintButton>
            </>
          }
        />
        {ok === "salvato" ? <Notice tone="ok" className="mb-6">Verbale salvato.</Notice> : null}
        {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      </div>

      <article className="meeting-minutes-sheet" aria-label={`Verbale: ${sheet.title}`}>
        <header className="meeting-minutes-header">
          <div className="meeting-minutes-club">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/loghi/pb-pixel.svg" alt="" aria-hidden="true" className="meeting-minutes-logo" />
            <div>
              <div className="meeting-minutes-club-name">{sheet.clubName}</div>
              <div className="meeting-minutes-kicker">{sheet.clubKicker}</div>
            </div>
          </div>
          <div className="meeting-minutes-document-meta">
            <span>Data</span>
            <strong>{sheet.dateLabel || "—"}</strong>
          </div>
        </header>

        <h1 className="meeting-minutes-title">{sheet.title}</h1>

        <section className="meeting-minutes-meta" aria-label="Dati del verbale">
          <div className="meeting-minutes-detail">
            <span className="meeting-minutes-detail-label">Tipo di riunione</span>
            <span>{sheet.typeLabel}</span>
          </div>
          <div className="meeting-minutes-detail">
            <span className="meeting-minutes-detail-label">Data</span>
            <span>{sheet.dateLabel || "—"}</span>
          </div>
          <div className="meeting-minutes-detail">
            <span className="meeting-minutes-detail-label">Luogo</span>
            <span>{sheet.placeLabel}</span>
          </div>
        </section>

        <section className="meeting-minutes-section">
          <h2>Partecipanti</h2>
          {sheet.participantLines.length ? (
            <div className="meeting-minutes-text">
              {sheet.participantLines.map((line, index) => (
                <p key={`${line}-${index}`}>{line}</p>
              ))}
            </div>
          ) : (
            <p className="meeting-minutes-muted">—</p>
          )}
        </section>

        <section className="meeting-minutes-section">
          <h2>Ordine del giorno</h2>
          {sheet.agendaLines.length ? (
            <div className="meeting-minutes-text">
              {sheet.agendaLines.map((line, index) => (
                <p key={`${line}-${index}`}>{line}</p>
              ))}
            </div>
          ) : (
            <p className="meeting-minutes-muted">—</p>
          )}
        </section>

        <section className="meeting-minutes-section">
          <h2>Testo del verbale</h2>
          {sheet.bodyParagraphs.length ? (
            <div className="meeting-minutes-text">
              {sheet.bodyParagraphs.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>
          ) : (
            <p className="meeting-minutes-muted">—</p>
          )}
        </section>

        <footer className="meeting-minutes-signatures">
          {sheet.signatures.map((signature) => (
            <div key={signature.label} className="meeting-minutes-signature">
              <div className="meeting-minutes-signature-line" aria-hidden="true" />
              <div className="meeting-minutes-signature-label">{signature.label}</div>
            </div>
          ))}
        </footer>
      </article>
    </div>
  );
}
