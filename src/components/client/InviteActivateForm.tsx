"use client";

import { useFormStatus } from "react-dom";
import { acceptOperatorInviteAction } from "@/app/actions";

function ActivateButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-disabled={pending} className="btn-primary w-full disabled:cursor-wait disabled:opacity-60">
      {pending ? "Attivazione…" : "Attiva account"}
    </button>
  );
}

/** Modulo di attivazione dell'invito operatore: password e conferma, con pulsante bloccato durante l'invio. */
export function InviteActivateForm({ token }: { token: string }) {
  return (
    <form action={acceptOperatorInviteAction} className="mt-6 space-y-4">
      <input type="hidden" name="token" value={token} />
      <div>
        <label className="label" htmlFor="invite-password">Password *</label>
        <input
          id="invite-password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          className="input"
          placeholder="Almeno 8 caratteri"
        />
      </div>
      <div>
        <label className="label" htmlFor="invite-confirm">Conferma password *</label>
        <input
          id="invite-confirm"
          name="confirm"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          className="input"
          placeholder="Ripeti la password"
        />
      </div>
      <ActivateButton />
    </form>
  );
}
