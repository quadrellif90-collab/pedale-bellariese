import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon, PageHeader } from "@/components/ui";
import { PrintButton } from "@/components/client/PrintButton";
import { requireStaffPage } from "@/lib/auth";
import { getSiteSettings } from "@/lib/content";
import { COLLECTIONS, getDoc } from "@/lib/firebase";
import { buildPaymentReceipt } from "@/lib/payment-receipt";

export const dynamic = "force-dynamic";

export const metadata = { title: "Ricevuta di pagamento" };

export default async function PaymentReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireStaffPage("payments.manage");
  const payment = await getDoc(COLLECTIONS.payments, id).catch(() => null);
  if (!payment) notFound();
  const [member, settings] = await Promise.all([
    payment.memberId ? getDoc(COLLECTIONS.members, String(payment.memberId)).catch(() => null) : Promise.resolve(null),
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
          href="/gestione/pagamenti"
          className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
        >
          <Icon name="arrow" className="rotate-180" /> Pagamenti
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

      <article className="payment-receipt" aria-label="Ricevuta di pagamento">
        <header className="payment-receipt-header">
          <div className="payment-receipt-club">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/loghi/pb-pixel.svg" alt="" aria-hidden="true" className="payment-receipt-logo" />
            <div>
              <div className="payment-receipt-club-name">{receipt.clubName}</div>
              <div className="payment-receipt-club-kicker">Ricevuta di pagamento</div>
            </div>
          </div>
          <div className="payment-receipt-box">
            <div className="payment-receipt-number">Ricevuta n. {receipt.receiptNumber}</div>
            <div className="payment-receipt-date">Data: {receipt.dateLabel}</div>
          </div>
        </header>

        <table className="payment-receipt-table">
          <tbody>
            {receipt.rows.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                <td>{row.value}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <footer className="payment-receipt-footer">
          <div className="payment-receipt-signature">
            <span className="payment-receipt-signature-label">{receipt.signatureLabel}</span>
            <div className="payment-receipt-signature-line" aria-hidden="true" />
          </div>
          <p className="payment-receipt-note">{receipt.documentNote}</p>
        </footer>
      </article>
    </div>
  );
}
