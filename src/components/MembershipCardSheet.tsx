import type { MembershipCardData } from "@/lib/membership-card";

/** Tessera socio in formato carta, condivisa tra area soci e gestionale. */
export function MembershipCardSheet({ card, qr }: { card: MembershipCardData; qr: string }) {
  const certClass =
    card.certificate.tone === "ok"
      ? "membership-card-cert-ok"
      : card.certificate.tone === "warn"
        ? "membership-card-cert-warn"
        : card.certificate.tone === "danger"
          ? "membership-card-cert-danger"
          : "";
  return (
    <section className="membership-card-area" aria-label="Anteprima della tessera socio">
      <div className="overflow-x-auto pb-3">
        <div className="membership-card">
          <div className="membership-card-stripe" />
          <div className="membership-card-body">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/loghi/pb-pixel.svg" alt="Logo Pedale Bellariese" className="membership-card-logo" />
            <div className="membership-card-main">
              <div className="membership-card-club">{card.clubName}</div>
              <div className="membership-card-name">{card.fullName}</div>
              <div className="membership-card-meta">
                <span className={certClass}>Certificato: {card.certificate.label}</span>
                <span>Stato: {card.memberStatusLabel}</span>
              </div>
            </div>
            {qr ? (
              <div className="membership-card-qr">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qr} alt={`QR personale di ${card.fullName} per il check-in`} width={220} height={220} />
              </div>
            ) : null}
          </div>
          <div className="membership-card-band">
            <span>Stagione {card.season}</span>
            <span>{card.cardNumberLabel}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
