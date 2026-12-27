import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon, Notice, PageHeader } from "@/components/ui";
import { PrintButton } from "@/components/client/PrintButton";
import { MembershipCardSheet } from "@/components/MembershipCardSheet";
import { requireStaffPage } from "@/lib/auth";
import { getMemberCertificates, getMemberMemberships, getSiteSettings } from "@/lib/content";
import { COLLECTIONS, getDoc, getSetting } from "@/lib/firebase";
import { buildStaffMembershipCard } from "@/lib/membership-card";
import { getSeasonSettings } from "@/lib/seasons-server";
import { checkinLink, checkinSecret } from "@/lib/checkin";
import { siteUrl } from "@/lib/seo";
import { qrDataUrl } from "@/lib/qr";
import { fullName, todayInRome } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Tessera socio" };

export default async function AdminMemberCardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireStaffPage("members.read");
  const member = await getDoc(COLLECTIONS.members, id).catch(() => null);
  if (!member) notFound();
  const [certificates, memberships, settings, system, seasonSettings] = await Promise.all([
    getMemberCertificates(member.id),
    getMemberMemberships(member.id),
    getSiteSettings(),
    getSetting<any>("system", {}).catch(() => ({})),
    getSeasonSettings(),
  ]);
  const today = todayInRome();
  const qrLink = checkinLink(siteUrl(), member.id, checkinSecret(system));
  const card = buildStaffMembershipCard({
    member,
    certificates,
    memberships,
    year: seasonSettings.activeYear,
    today,
    qrLink,
    clubName: settings.club_name || "Pedale Bellariese",
  });
  if (!card) notFound();
  const qr = qrLink ? qrDataUrl(qrLink, { margin: 1 }) : "";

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
          kicker="Tessera socio"
          title={fullName(member)}
          intro="La tessera del club pronta da stampare o salvare in PDF dalla finestra di stampa del browser. Il QR apre il check-in agli eventi con la scheda del socio già selezionata."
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
    </div>
  );
}
