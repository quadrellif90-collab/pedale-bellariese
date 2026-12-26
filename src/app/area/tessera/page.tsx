import Link from "next/link";
import { Icon, Notice, PageHeader } from "@/components/ui";
import { PrintButton } from "@/components/client/PrintButton";
import { MembershipCardSheet } from "@/components/MembershipCardSheet";
import { requireMemberPage } from "@/lib/auth";
import { getMemberCertificates, getMemberMemberships, getSiteSettings } from "@/lib/content";
import { getSetting } from "@/lib/firebase";
import { buildMembershipCard, currentSeasonYear } from "@/lib/membership-card";
import { checkinLink, checkinSecret } from "@/lib/checkin";
import { siteUrl } from "@/lib/seo";
import { qrDataUrl } from "@/lib/qr";
import { formatDate, todayInRome } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Tessera socio" };

export default async function MembershipCardPage() {
  const session = await requireMemberPage();
  const member = session.member;
  const [certificates, memberships, settings, system] = await Promise.all([
    getMemberCertificates(member.id),
    getMemberMemberships(member.id),
    getSiteSettings(),
    getSetting<any>("system", {}).catch(() => ({})),
  ]);
  const today = todayInRome();
  const qrLink = checkinLink(siteUrl(), member.id, checkinSecret(system));
  const card = buildMembershipCard({
    member,
    certificates,
    memberships,
    year: currentSeasonYear(today),
    today,
    qrLink,
    clubName: settings.club_name || "Pedale Bellariese",
  });
  const qr = qrLink ? qrDataUrl(qrLink, { margin: 1 }) : "";
  return (
    <div>
      <div className="no-print">
        <PageHeader
          kicker="Tessera socio"
          title="La tua tessera."
          intro="La tessera del club pronta da stampare o salvare in PDF dalla finestra di stampa del browser. Il QR apre il check-in agli eventi con la tua scheda già selezionata."
          actions={
            <PrintButton className="btn-primary btn-sm">
              <Icon name="download" /> Stampa tessera
            </PrintButton>
          }
        />
        {card.warnings.map((w) => (
          <Notice key={w.text} tone={w.tone} className="mb-4">
            {w.text}
          </Notice>
        ))}
      </div>

      <MembershipCardSheet card={card} qr={qr} />
      <p className="no-print mt-2 text-xs leading-relaxed text-nero/65">
        Formato tessera 85,6 × 54 mm. Il pulsante «Stampa tessera» isola la tessera sul foglio, una per pagina; dalla finestra di stampa puoi anche salvare il PDF.
      </p>

      <div className="no-print mt-8 grid gap-4 sm:grid-cols-2">
        <section className="card-flat text-sm leading-relaxed text-nero/70">
          <div className="eyebrow mb-2">Dati sulla tessera</div>
          <ul className="space-y-1">
            <li><strong>Socio:</strong> {card.fullName}</li>
            <li><strong>Stagione:</strong> {card.season}{card.validUntil ? ` · valida fino al ${formatDate(card.validUntil)}` : ""}</li>
            <li><strong>Tessera:</strong> {card.cardNumberLabel}</li>
            <li><strong>Certificato:</strong> {card.certificate.label}{card.certificateExpiresOn ? ` · scadenza ${formatDate(card.certificateExpiresOn)}` : ""}</li>
          </ul>
        </section>
        <section className="card-flat text-sm leading-relaxed text-nero/70">
          <div className="eyebrow mb-2">Come si usa</div>
          <p>
            Mostra la tessera o il solo QR allo staff all&apos;ingresso di uscite, gare ed eventi: si apre la pagina di check-in con la tua scheda già selezionata. Se cambiano i tuoi dati o il certificato, torna qui per stampare la versione aggiornata.
          </p>
          <Link href="/area" className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-nero underline decoration-cyano decoration-2 underline-offset-4 hover:text-cyano-dark">
            Torna alla Panoramica <Icon name="arrow" />
          </Link>
        </section>
      </div>
    </div>
  );
}
