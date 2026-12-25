import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon, PageHeader } from "@/components/ui";
import { PrintButton } from "@/components/client/PrintButton";
import { requireStaffPage } from "@/lib/auth";
import { getSiteSettings } from "@/lib/content";
import { COLLECTIONS, getDoc } from "@/lib/firebase";
import { buildWelcomeLetter } from "@/lib/welcome-letter";
import { fullName, todayInRome } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Lettera di benvenuto" };

export default async function MemberWelcomeLetterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireStaffPage("members.read");
  const [member, settings] = await Promise.all([
    getDoc(COLLECTIONS.members, id).catch(() => null),
    getSiteSettings(),
  ]);
  if (!member) notFound();
  const letter = buildWelcomeLetter({ member, settings, today: todayInRome() });

  return (
    <div>
      <div className="no-print">
        <Link
          href={`/gestione/soci/${member.id}`}
          className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
        >
          <Icon name="arrow" className="rotate-180" /> Scheda socio
        </Link>
        <PageHeader
          kicker="Lettera di benvenuto"
          title={fullName(member)}
          intro="Foglio A4 verticale in bianco e nero, pronto da stampare o salvare in PDF dalla finestra di stampa del browser. Menu e pulsanti vengono nascosti in stampa."
          actions={
            <PrintButton className="btn-primary btn-sm">
              <Icon name="download" /> Stampa lettera
            </PrintButton>
          }
        />
      </div>

      <article className="welcome-letter" aria-label="Lettera di benvenuto">
        <header className="welcome-letter-header">
          <div className="welcome-letter-club">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/loghi/pb-pixel.svg" alt="" aria-hidden="true" className="welcome-letter-logo" />
            <div>
              <div className="welcome-letter-club-name">{letter.clubName}</div>
              <div className="welcome-letter-club-kicker">{letter.clubKicker}</div>
            </div>
          </div>
          <div className="welcome-letter-date-place">{letter.datePlaceLabel}</div>
        </header>

        <div className="welcome-letter-recipient">
          <div className="welcome-letter-recipient-name">{letter.recipientName}</div>
          {letter.recipientLines.map((line, index) => (
            <div key={`${line}-${index}`}>{line}</div>
          ))}
        </div>

        {letter.memberRows.length ? (
          <div className="welcome-letter-details">
            {letter.memberRows.map((row) => (
              <div key={row.label} className="welcome-letter-detail">
                <span className="welcome-letter-detail-label">{row.label}</span>
                <span>{row.value}</span>
              </div>
            ))}
          </div>
        ) : null}

        <div className="welcome-letter-body">
          <p className="welcome-letter-salutation">{letter.salutation}</p>
          {letter.bodyParagraphs.map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))}
          <ol className="welcome-letter-steps">
            {letter.instructions.map((step) => (
              <li key={step.title}>
                <strong>{step.title}:</strong> {step.text}
              </li>
            ))}
          </ol>
        </div>

        {letter.hasPaymentInfo ? (
          <section className="welcome-letter-payment">
            <h2 className="welcome-letter-payment-title">Quote e pagamenti</h2>
            {letter.paymentRows.map((row) => (
              <div key={row.label} className="welcome-letter-detail">
                <span className="welcome-letter-detail-label">{row.label}</span>
                <span>{row.value}</span>
              </div>
            ))}
            {letter.paymentNote ? <p className="welcome-letter-note">{letter.paymentNote}</p> : null}
            {letter.membershipNote ? <p className="welcome-letter-note">{letter.membershipNote}</p> : null}
          </section>
        ) : null}

        <footer className="welcome-letter-footer">
          <div className="welcome-letter-signature">
            <p className="welcome-letter-closing">Un caro saluto,</p>
            <div className="welcome-letter-signature-line" aria-hidden="true" />
            <div className="welcome-letter-signature-label">{letter.signatureLabel}</div>
            <div className="welcome-letter-signature-club">{letter.signatureClub}</div>
          </div>
          {letter.clubContactLines.length ? (
            <div className="welcome-letter-contacts">
              {letter.clubContactLines.map((line, index) => (
                <div key={`${line}-${index}`}>{line}</div>
              ))}
            </div>
          ) : null}
        </footer>
      </article>
    </div>
  );
}
