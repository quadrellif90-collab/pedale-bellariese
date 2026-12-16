# Stato del progetto

Aggiornare questo file a ogni modifica significativa (agenti: è la vostra checklist). Prossimi passi pianificati: `docs/ROADMAP.md`.

## Implementato

- [x] App Next.js 16 (App Router, TypeScript, Tailwind), Dockerfile, PWA manifest + service worker.
- [x] Schema Appwrite completo (33 tabelle) + bootstrap idempotente + bucket + Function cron + segreti interni.
- [x] Auth: registrazione atleta, login, logout, verifica email, recupero/reimpostazione password, primo admin via `BOOTSTRAP_ADMIN_EMAIL`.
- [x] Ruoli e permessi configurabili (preset + ruoli custom + matrice), registro attività.
- [x] Sito pubblico: home, club, news, eventi, vestiario, diventa socio, contatti, privacy, disiscrizione, pagine auth, 404.
- [x] Area soci: panoramica, profilo, certificati e documenti (upload/download privati), tesseramento, vestiario con ordini a finestra, eventi con lista d'attesa e promozione, comunicazioni, preferenze canali + Telegram + push.
- [x] Gestione: dashboard, soci (creazione/modifica/stato), certificati (approva/rifiuta), tesseramenti e incassi, vestiario (capi, varianti, campagne, ordini), eventi (creazione, modifica, iscritti), comunicazioni (composer multi-canale, test, programmazione, log), mailing list, contenuti (news + pagine), sponsor e messaggi dal modulo contatti, import CSV/XLSX + ZIP PDF, utenti e ruoli, impostazioni (sito, email, Telegram, promemoria, sistema/cron).
- [x] Notifiche: Brevo, Telegram (bot + canale + webhook), Web Push VAPID, centro notifiche interno; coda con retry e statistiche.
- [x] Promemoria: certificati, tesseramenti, campagne vestiario, digest compleanni; deduplica.
- [x] Mailing list pubblica con doppio opt-in, conferma e disiscrizione.
- [x] Rate limiting su login, registrazione, recupero password, contatti, iscrizione mailing e verifica MFA, con contatore condiviso nella tabella `rate_limits` (incremento atomico) e ripiego in memoria se Appwrite non risponde.
- [x] Capienze eventi e limiti ordini vestiario: verifica dopo la scrittura; con richieste concorrenti resta chi si è registrato prima, l'altra iscrizione va in lista d'attesa o viene annullata con messaggio.
- [x] Header HTTP di base (X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, HSTS) in `next.config.ts`.
- [x] Recupero account MFA: dalla schermata `/mfa` si passa al codice di recupero («Ho perso il telefono»), con rate limit e voce nel registro attività.
- [x] Test unitari del parser di import (`tests/import-parse.test.ts`): riconoscimento intestazioni e sinonimi, file ZIP con metadati macOS, singolo file, limite di dimensione, ricerca allegati. La logica pura è in `src/lib/import-parse.ts`, usata da `src/lib/import.ts`.
- [x] CI GitHub Actions (`.github/workflows/ci.yml`): `npm ci`, `typecheck`, `test`, `build` a ogni push e pull request.
- [x] MFA TOTP per operatori: attivazione da Gestione → Sicurezza MFA con email verificata, challenge di login su `/mfa`, codici di recupero monouso, rigenerazione codici e disattivazione.
- [x] Template comunicazioni editabili da UI: creazione, modifica, eliminazione e precompilazione del composer.
- [x] Import con anteprima che conserva i file temporanei nel bucket privato: conferma dell'import dalla pagina del lotto senza ricaricarli; il cron rimuove i file temporanei delle analisi più vecchie di 7 giorni.
- [x] Export dati socio in JSON da area soci e da gestione; anonimizzazione GDPR da scheda socio (elimina file e account, azzera anagrafica, disiscrive mailing list).
- [x] Webhook Brevo per hard bounce, soft bounce, spam e disiscrizioni: aggiorna mailing list, consenso marketing, consegne e registro attività.
- [x] Filtri audience per tag soci e iscritti a un evento, oltre a stato, certificati e quote.
- [x] Registrazione incasso da UI per tesseramenti, ordini vestiario e iscrizioni eventi (target `payments`).
- [x] Documentazione per agenti e operativa; test unitari su funzioni di dominio e utility.
- [x] Pagina Gestione → **Messa in esercizio** (Fase 0): controlli guidati con stato reale di Appwrite (tabelle, bucket, amministratori, soci, certificati in attesa, quote da incassare), Function cron e Telegram; «Esegui verifica» lascia una voce nel registro attività (`src/lib/setup-check.ts`, `src/lib/setup.ts`).
- [x] Stato reale della Function cron: `refreshTickFunctionStatus` legge i deployment Appwrite (`waiting`, `processing`, `building`, `ready`, `active`, `failed`) e lo salva in `settings/system`; pulsante «Aggiorna stato Function» in Impostazioni → Sistema.
- [x] Workflow GitHub per agenti in `AGENTS.md` (ramo, PR, commit, CI, preview, aggiornamento STATUS/ROADMAP/DATA_MODEL).

## Non ancora implementato / limiti noti

- [ ] Webhook Brevo: configurazione manuale dell'URL in Brevo (l'URL con segreto è mostrato in Impostazioni → Sistema).
- [ ] Test end-to-end browser automatizzati.
- [ ] Capienze e limiti: la verifica post-scrittura non è una transazione; in caso di richieste simultanee si può avere un passaggio temporaneo sopra il limite, poi corretto. Da provare sul runtime reale.
- [ ] Content-Security-Policy non ancora impostata: va provata con media Appwrite e service worker prima di attivarla.

## Verifiche eseguite

- Build Docker completo e typecheck Next.js: **passato** tramite pubblicazione preview FreeMilk (`npm install`, `npm run build`).
- Smoke test nel browser e test end-to-end: non eseguiti in questo ambiente.
- Test Vitest: inclusi nel repo, non eseguiti qui (nessuna shell); eseguibili con `npm run test` in locale/CI.
- CI GitHub Actions (`.github/workflows/ci.yml`): il workflow è nel repo, ma sul repository privato il job non è partito per fatturazione GitHub («recent account payments have failed or your spending limit needs to be increased»); va sistemato in GitHub → Settings → Billing oppure reso pubblico il repository (Actions gratuito).
- Runtime con Appwrite reale (bootstrap, login, invii, webhook Brevo): da verificare dopo l'inserimento delle chiavi e il primo Run.
