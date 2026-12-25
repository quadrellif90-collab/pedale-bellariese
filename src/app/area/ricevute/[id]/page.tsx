import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon, PageHeader } from "@/components/ui";
import { PrintButton } from "@/components/client/PrintButton";
import { PaymentReceiptSheet } from "@/components/PaymentReceiptSheet";
import { requireMemberPage } from "@/lib/auth";
import { getSiteSettings } from "@/lib/content";
import { COLLECTIONS, getDoc } from "@/lib/firebase";
import { buildPaymentReceipt, paymentBelongsToMember } from "@/lib/payment-receipt";

export const dynamic = "force-dynamic";

export const metadata = { title: "Ricevuta di pagamento" };

export default async function MemberPaymentReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireMemberPage();
  const payment = await getDoc(COLLECTIONS.payments, id).catch(() => null);
  if (!payment || !paymentBelongsToMember(payment, session.memberId)) notFound();
  const [member, settings] = await Promise.all([
    getDoc(COLLECTIONS.members, session.memberId).catch(() => null),
    getSiteSettings(),
  ]);
  const receipt = buildPaymentReceipt({
    payment,
    member,
    clubName: settings.club_name || "Pedale Bellariese",
  });

  return (
    <div>
      <div className="no-print">
        <Link
          href="/area/tesseramento"
          className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
        >
          <Icon name="arrow" className="rotate-180" /> Tesseramento
        </Link>
        <PageHeader
          kicker="Ricevuta di pagamento"
          title="Ricevuta."
          intro="Foglio A4 verticale in bianco e nero, pronto da stampare o salvare in PDF dalla finestra di stampa del browser. Menu e pulsanti vengono nascosti in stampa."
          actions={
            <PrintButton className="btn-primary btn-sm">
              <Icon name="download" /> Stampa ricevuta
            </PrintButton>
          }
        />
      </div>

      <PaymentReceiptSheet receipt={receipt} />
    </div>
  );
}
