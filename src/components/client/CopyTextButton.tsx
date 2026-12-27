"use client";

import { useState } from "react";

/** Copia un testo (per esempio un link di pagamento) negli appunti del telefono o del computer. */
export function CopyTextButton({
  value,
  label = "Copia link",
  className = "btn-outline btn-sm",
}: {
  value: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button type="button" onClick={copy} className={className}>
      {copied ? "Link copiato" : label}
    </button>
  );
}
