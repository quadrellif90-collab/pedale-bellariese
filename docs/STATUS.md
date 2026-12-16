# Stato del progetto

Aggiornare questo file a ogni modifica significativa (agenti: è la vostra checklist). Prossimi passi pianificati: `docs/ROADMAP.md`.

## Implementato

- [x] App Next.js 16 (App Router, TypeScript, Tailwind), Dockerfile, PWA manifest + service worker.
- [x] Schema Appwrite completo (32 tabelle) + bootstrap idempotente + bucket + Function cron + segreti interni.
- [x] Auth: registrazione atleta, login, logout, verifica email, recupero/reimpostazione password, primo admin via `BOOTSTRAP_ADMIN_EMAIL`.
- [x] Ruoli e permessi configurabili (preset + ruoli custom + matrice), registro attività.
- [x] Sito pubblico: home, club, news, eventi, vestiario, diventa socio, contatti, privacy, disiscrizione, pagine auth, 404.
- [x] Area soci: panoramica, profilo, certificati e documenti (upload/download privati), tesseramento, vestiario con ordini a finestra, eventi con lista d'attesa e promozione, comunicazioni, preferenze canali + Telegram + push.
- [x] Gestione: dashboard, soci (creazione/modifica/stato), certificati (approva/rifiuta), tesseramenti e incassi, vestiario (capi, varianti, campagne, ordini), eventi (creazione, modifica, iscritti), comunicazioni (composer multi-canale, test, programmazione, log), mailing list, contenuti (news + pagine), sponsor e messaggi dal modulo contatti, import CSV/XLSX + ZIP PDF, utenti e ruoli, impostazioni (sito, email, Telegram, promemoria, sistema/cron).
- [x] Notifiche: Brevo, Telegram (bot + canale + webhook), Web Push VAPID, centro notifiche interno; coda con retry e statistiche.
- [x] Promemoria: certificati, tesseramenti, campagne vestiario, digest compleanni; deduplica.
- [x] Mailing list pubblica con doppio opt-in, conferma e disiscrizione.
- [x] Rate limiting applicativo su login, registrazione, recupero password, contatti, iscrizione mailing e verifica MFA (in memoria per istanza).
- [x] MFA TOTP per operatori: attivazione da Gestione → Sicurezza MFA con email verificata, challenge di login su `/mfa`, codici di recupero monouso, rigenerazione codici e disattivazione.
- [x] Template comunicazioni editabili da UI: creazione, modifica, eliminazione e precompilazione del composer.
- [x] Import con anteprima che conserva i file temporanei nel bucket privato: conferma dell'import dalla pagina del lotto senza ricaricarli; il cron rimuove i file temporanei delle analisi più vecchie di 7 giorni.
- [x] Export dati socio in JSON da area soci e da gestione; anonimizzazione GDPR da scheda socio (elimina file e account, azzera anagrafica, disiscrive mailing list).
- [x] Webhook Brevo per hard bounce, soft bounce, spam e disiscrizioni: aggiorna mailing list, consenso marketing, consegne e registro attività.
- [x] Filtri audience per tag soci e iscritti a un evento, oltre a stato, certificati e quote.
- [x] Registrazione incasso da UI per tesseramenti, ordini vestiario e iscrizioni eventi (target `payments`).
- [x] Documentazione per agenti e operativa; test unitari su funzioni di dominio e utility.

## Non ancora implementato / limiti noti

- [ ] Webhook Brevo: configurazione manuale dell'URL in Brevo (l'URL con segreto è mostrato in Impostazioni → Sistema).
- [ ] Test end-to-end browser automatizzati.
- [ ] Concorrenza su capienze eventi e limiti ordini basata su conteggio applicativo (transazioni Appwrite non ancora usate); sufficiente per volumi di club, da rafforzare se necessario.
- [ ] Rate limiting distribuito: il contatore è in memoria, quindi con più istanze del server il limite è per istanza; Appwrite applica comunque i propri limiti su API e auth.
- [ ] Recupero account con codice di recupero MFA solo dalla schermata `/mfa` (non esiste ancora una pagina dedicata «ho perso il telefono»).

## Verifiche eseguite

- Build Docker completo e typecheck Next.js: **passato** tramite pubblicazione preview FreeMilk (`npm install`, `npm run build`).
- Smoke test nel browser e test end-to-end: non eseguiti in questo ambiente.
- Test Vitest: inclusi nel repo, non eseguiti qui (nessuna shell); eseguibili con `npm run test` in locale/CI.
- Runtime con Appwrite reale (bootstrap, login, invii, webhook Brevo): da verificare dopo l'inserimento delle chiavi e il primo Run.
