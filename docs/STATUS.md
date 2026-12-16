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
- [x] Content-Security-Policy con nonce per request in `src/proxy.ts` (Next 16): `script-src` con `'nonce-…'` e `'strict-dynamic'`, nessun `'unsafe-inline'`; due stadi con `CSP_MODE` (`report-only` di default, `enforce`), collector `/api/csp-report` con rate limit e log troncato; logica pura in `src/lib/csp.ts` coperta da `tests/csp.test.ts`.
- [x] Segreti di sistema rigenerabili da Impostazioni: `cron_secret` (con ridistribuzione della Function), webhook Telegram (riconfigurato automaticamente) e webhook Brevo (URL aggiornato via API Brevo), conferma `RIGENERA`, data ultima rotazione in `settings/system.secrets_rotated_at`, audit `sistema.segreto-ruotato`; VAPID in sola lettura. `unsubscribe_secret` separato, con verifica che accetta anche i token legacy.
- [x] Allineamento servizi da Gestione → Impostazioni (`#allineamento`): stato per Appwrite, Function cron, webhook Telegram, webhook Brevo e chiavi push VAPID (`src/lib/services-check.ts`), verifica live (`?verifica=1` → `collectServicesReport`) e «Allinea tutti i servizi» (`syncAllServices`: genera i segreti mancanti, ridistribuisce la Function cron, reimposta il webhook Telegram, crea/aggiorna il webhook Brevo via API con `src/lib/brevo.ts` e `src/lib/webhook-sync.ts`); audit `sistema.servizi-allineati`. All'avvio del server (`src/instrumentation.ts`) un reconcile in background allinea i servizi con throttle di 6 ore (`settings/system.services_synced_at`). La route webhook Brevo normalizza gli eventi camelCase/snake_case con `normalizeBrevoEvent`. Test: `tests/webhook-sync.test.ts` (10) e `tests/services-check.test.ts` (9).
- [x] Recupero account MFA: dalla schermata `/mfa` si passa al codice di recupero («Ho perso il telefono»), con rate limit e voce nel registro attività.
- [x] Test unitari del parser di import (`tests/import-parse.test.ts`): riconoscimento intestazioni e sinonimi, file ZIP con metadati macOS, singolo file, limite di dimensione, ricerca allegati. La logica pura è in `src/lib/import-parse.ts`, usata da `src/lib/import.ts`.
- [x] CI GitHub Actions (`.github/workflows/ci.yml`): `npm install`, `typecheck`, `test`, `build` a ogni push e pull request.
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
- [x] **Stack gratuito e portabilità**: endpoint/progetto/database/bucket/id Function/URL/cron da variabili d'ambiente (`src/lib/deploy-config.ts`, `src/lib/appwrite/schema.ts`); unico bucket `files` con permessi per singolo file sul piano Free e fallback di lettura sui vecchi bucket `documents`/`media`; cron configurabile (`CRON_SCHEDULE`, default `0 * * * *`) riallineato dal bootstrap; `Dockerfile` multi-stage `standalone` non-root con healthcheck `/api/health`; export completo del database in NDJSON (`/api/export/completo`, permesso `settings.manage`, segreti oscurati); `.env.example` riscritto; `docs/MIGRATION.md` con procedura di spostamento e backup; test `tests/deploy-config.test.ts` (17).

- [x] **Progetto Appwrite reale creato e bootstrap verificato** (16/12/2026): progetto `pedale-bellariese` (region `fra`, org «Personal Projects»), database `pedale_bellariese` con **33 tabelle** e **48 indici**, bucket unico `files` (`fileSecurity` attivo, 25 MB, estensioni documenti+immagini), seed di 6 ruoli, 36 permessi di ruolo, 4 tipi di tesseramento, 3 pagine e le righe `settings`. Il primo giro ha lasciato 64 avvisi sugli indici («colonna non ancora disponibile»); il secondo giro (bootstrap idempotente) è passato con **0 avvisi**. Function cron non ancora creata: richiede `APP_URL`.
- [x] **Riconoscimento indirizzi di anteprima senza cablare un provider** (16/12/2026): `isPreviewHost` in `src/lib/setup-check.ts` tratta come non pubblici `localhost`, IP, `*.local`, `*.appwrite.site` e i suffissi in `PREVIEW_HOST_SUFFIXES` (nuova variabile in `.env.example`); il controllo «Dominio pubblico» non dipende più dal nome di un hosting.
- [x] **Server MCP Brevo integrato in Kilo** (16/12/2026): `.kilo/kilo.json` con `https://mcp.brevo.com/v1/brevo/mcp`, `oauth: false` e header `Authorization: Bearer {env:BREVO_MCP_TOKEN}` (chiave solo in variabile d'ambiente utente, nessun segreto nel repo); permessi `brevo_*: ask`. Il server richiede una nuova sessione Kilo per comparire tra i tool; la connessione è stata verificata via HTTP e oggi si ferma sul 401 di Brevo per IP non autorizzato.
- [x] **API key persistente Appwrite collegata** (16/12/2026): creata dalla Appwrite Console (non creabile da CLI/MCP: la sessione OAuth è un JWT e risponde `key_creation_denied`), 130 scope, salvata **fuori dal repo** (file credenziali sul Desktop, `.env` locale gitignorato e variabili utente Windows). Verifica con `next start`: `/api/health` `backendConfigured:true`, bootstrap idempotente con 33 tabelle e **0 avvisi**, pagine pubbliche 200, `/gestione` e `/area` 307 verso il login. Chiave ephemeral usata per il primo bootstrap rimossa.
- [x] **Brevo: API key v3 e chiave MCP collegate** (16/12/2026): `BREVO_API_KEY` in `.env` locale e variabile utente, `BREVO_MCP_TOKEN` (stessa chiave in base64) per il server MCP. La chiave è valida ma l'account rifiuta le chiamate per IP non autorizzato: vedi il limite qui sotto.

## Non ancora implementato / limiti noti


- [ ] Webhook Brevo: `BREVO_API_KEY` è stata impostata (`.env` locale + variabili utente Windows + server MCP `brevo` in `.kilo/kilo.json`), ma Brevo risponde **401** perché l'account ha una restrizione IP e l'indirizzo di questo ambiente (`151.67.99.161`) non è in allowlist. Da sbloccare in https://app.brevo.com/security/authorised_ips (aggiungere l'IP, o disattivare la restrizione), poi riprovare `syncAllServices`: la creazione/aggiornamento del webhook e i 7 eventi (`hardBounce`, `softBounce`, `blocked`, `spam`, `invalid`, `deferred`, `unsubscribed`) restano da verificare contro il servizio reale.
- [ ] Allineamento servizi non verificato contro i servizi reali: creazione/aggiornamento webhook Brevo via API e visibilità dei 7 eventi (`hardBounce`, `softBounce`, `blocked`, `spam`, `invalid`, `deferred`, `unsubscribed`) vanno provati con le chiavi reali del club.
- [ ] Portabilità non verificata end-to-end: il passaggio a un altro progetto Appwrite (bootstrap + reimport dell'export NDJSON) e il container Docker su un host reale non sono stati provati; serve un progetto di prova con le chiavi del club.
- [ ] Piano Free: nessun backup automatico (usare l'export NDJSON) e progetto in pausa dopo una settimana di inattività (serve almeno una visita periodica al sito).
- [ ] Test end-to-end browser automatizzati.
- [ ] Capienze e limiti: la verifica post-scrittura non è una transazione; in caso di richieste simultanee si può avere un passaggio temporaneo sopra il limite, poi corretto. Da provare sul runtime reale.
- [ ] Content-Security-Policy in modalità `report-only`: va osservata in preview (media Appwrite, service worker, push) e portata a `enforce` con `CSP_MODE=enforce` solo dopo zero violazioni reali.
- [ ] Rotazione delle chiavi VAPID non prevista da UI: invaliderebbe tutte le sottoscrizioni push e si fa solo su un progetto nuovo.
- [ ] Rotazione dei segreti non verificata su Appwrite reale: ridistribuzione della Function, `setWebhook` Telegram e 401 del vecchio URL Brevo vanno provati in preview.

## Verifiche eseguite

- Build Docker completo e typecheck Next.js: **passato** tramite pubblicazione preview FreeMilk (`npm install`, `npm run build`).
- Su questa macchina (Node 26, `npm install` senza lockfile): `npm run typecheck`, `npm run test` (93 test in 8 file, inclusi `tests/deploy-config.test.ts`, `tests/csp.test.ts`, `tests/webhook-sync.test.ts`, `tests/services-check.test.ts` e `tests/setup-check.test.ts`) e `npm run build` **passati** con `output: "standalone"`; build senza route statiche, `Proxy (Middleware)` presente.
- Immagine Docker `standalone` (multi-stage, non-root, healthcheck): `Dockerfile` aggiornato ma **non costruita** in questo ambiente; da provare con `docker build` su un host con Docker.
- Export completo `/api/export/completo`: verificato con typecheck e build, **non provato** contro Appwrite reale.
- CSP provata con `next start` locale: `report-only` e `enforce` restituiscono l'header atteso, il nonce dell'header compare nell'HTML, `/api/*` non riceve la CSP e `/api/csp-report` accetta un report e lo scrive in log.
- Allineamento servizi (API Brevo, `setWebhook`, deploy Function) non eseguito contro i servizi reali: verificato solo con typecheck/test/build; da provare in preview.
- Smoke test con `next start` e chiave Appwrite reale (16/12/2026): `/api/health` `backendConfigured:true`, bootstrap idempotente (33 tabelle, 0 avvisi), `/`, `/news`, `/eventi`, `/club`, `/contatti`, `/login` rispondono 200; `/gestione` e `/area` 307 verso il login; `/api/csp-report` accetta un report.
- Test end-to-end browser automatizzati: da eseguire.
- CI GitHub Actions (`.github/workflows/ci.yml`): sul sito pubblico il job «verify» è partito e passato (45s) sulla PR #1 (`feat/fase1-csp-segreti-allineamento-servizi`), con `npm install`, `typecheck`, `test`, `build`.
- Runtime con Appwrite reale (bootstrap, login, invii, webhook Brevo): da verificare dopo l'inserimento delle chiavi e il primo Run.
