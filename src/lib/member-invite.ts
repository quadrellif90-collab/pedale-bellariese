export function canShowMemberInvite(member: any): boolean {
  const email = String(member?.email || "").trim();
  return Boolean(
    email.includes("@") &&
      !member?.wizardCompletedAt &&
      !member?.userId &&
      !member?.contactOnly &&
      !member?.inviteDisabled,
  );
}

/**
 * Messaggi operativi per l'invito socio: specifici, senza dati personali e
 * senza corpo grezzo del provider email.
 */
export function friendlyMemberInviteError(error: any): string {
  const raw = String(error?.message || error || "").trim();
  const lower = raw.toLowerCase();

  if (!raw || lower.includes("next_redirect")) {
    return "Invito non inviato: sessione o pagina non più valida. Ricarica Gestione → Soci e riprova.";
  }
  if (lower.includes("solo contatto") || lower.includes("invito disabilitato")) {
    return "Invito non inviato: questa scheda è solo contatto e ha gli inviti disabilitati.";
  }
  if (lower.includes("già collegata") || lower.includes("già attivata")) {
    return "Invito non inviato: la scheda è già collegata a un account o già attivata.";
  }
  if (lower.includes("doppione")) {
    return "Invito non inviato: possibile doppione email/codice fiscale. Risolvi le schede duplicate prima di invitare.";
  }
  if (lower.includes("email valida") || lower.includes("email non valida")) {
    return "Invito non inviato: il socio non ha un'email valida in scheda. Correggi l'email e riprova.";
  }
  if (lower.includes("socio non trovato")) {
    return "Invito non inviato: socio non trovato. Ricarica l'elenco soci e selezionalo di nuovo.";
  }
  if (lower.includes("permesso") || lower.includes("non puoi concedere")) {
    return "Invito non inviato: permessi insufficienti per i ruoli o gli override selezionati.";
  }
  if (lower.includes("ruolo") || lower.includes("ruoli")) {
    return "Invito non inviato: seleziona almeno un ruolo valido.";
  }
  if (lower.includes("brevo_api_key") || lower.includes("sendgrid_api_key") || lower.includes("canale email non è attivo")) {
    return "Invito non inviato: canale email non configurato. Controlla Impostazioni → Email.";
  }
  if (lower.includes("brevo ha rifiutato") || lower.includes("sendgrid ha rifiutato")) {
    const status = raw.match(/\((\d{3})\)/)?.[1];
    return `Invito non inviato: il provider email ha rifiutato l'invio${status ? ` (HTTP ${status})` : ""}. Verifica mittente e configurazione Brevo, poi riprova.`;
  }
  if (
    lower.includes("fetch failed") ||
    lower.includes("network") ||
    lower.includes("timeout") ||
    lower.includes("temporar") ||
    lower.includes("503") ||
    lower.includes("502")
  ) {
    return "Invito non inviato: errore temporaneo di rete o servizio. Ricarica la pagina e riprova tra qualche istante.";
  }
  // Errori già scritti per l'utente dalle validazioni applicative.
  if (/^(invito|il socio|questa scheda|scheda|possibile|per invitare|seleziona|uno dei ruoli|non puoi)/i.test(raw)) {
    return raw.startsWith("Invito non inviato") ? raw : `Invito non inviato: ${raw.charAt(0).toLowerCase()}${raw.slice(1)}`;
  }
  return "Invito non inviato: errore temporaneo durante la preparazione o l'invio. Ricarica Gestione → Soci e riprova; se resta, controlla Registro attività e configurazione email.";
}
