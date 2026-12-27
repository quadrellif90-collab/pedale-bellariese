"use client";

import { CopyTextButton } from "@/components/client/CopyTextButton";

/** Riquadro con il link firmato di pagamento da copiare e condividere. */
export function PaymentLinkBox({ url, label = "Link di pagamento" }: { url: string; label?: string }) {
  if (!url) return null;
  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-nero/70">{label}</summary>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          readOnly
          value={url}
          aria-label={label}
          className="input min-w-[180px] flex-1 text-xs"
          onFocus={(event) => event.currentTarget.select()}
        />
        <CopyTextButton value={url} />
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-nero/60">
        Link firmato per pagare online con Stripe senza accedere all&apos;area soci. Chi lo riceve vede solo i dati di questo pagamento: socio, causale e importo.
      </p>
    </details>
  );
}
