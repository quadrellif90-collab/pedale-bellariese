"use client";

import { cancelScheduledMessageAction } from "@/app/actions";

/**
 * Pulsante «Annulla» per una comunicazione programmata: chiede conferma prima
 * di inviare l'azione che la imposta come annullata.
 */
export function CancelScheduledMessageButton({ messageId, title }: { messageId: string; title?: string }) {
  return (
    <form
      action={cancelScheduledMessageAction}
      onSubmit={(event) => {
        const name = String(title || "").trim() || "comunicazione";
        if (!window.confirm(`Annullare la comunicazione programmata «${name}»? Non verrà più inviata.`)) {
          event.preventDefault();
        }
      }}
      className="inline"
    >
      <input type="hidden" name="message_id" value={messageId} />
      <button type="submit" className="btn-danger btn-sm">Annulla</button>
    </form>
  );
}
