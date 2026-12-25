import type { PaymentReceiptData } from "@/lib/payment-receipt";

/** Foglio A4 della ricevuta di pagamento, condiviso tra gestionale e area soci. */
export function PaymentReceiptSheet({ receipt }: { receipt: PaymentReceiptData }) {
  return (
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
  );
}
