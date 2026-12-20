# HANDOFF — Pedale Bellariese (ASD)

**Data:** 2026-12-19  
**Ramo:** `main` su `github` (`quadrellif90-collab/pedale-bellariese`)  
**Backend:** Firebase (Auth con session cookie `fb_session`, Firestore, Storage, Cloud Scheduler)  
**Comunicazioni:** SendGrid (email + event webhook), Telegram Bot API, Web Push VAPID

Fonti di verità: `AGENTS.md` (regole), `docs/STATUS.md` (stato), `docs/DATA_MODEL.md` (schema), `docs/OPERATIONS.md` (operazioni del club), `docs/ROADMAP.md` (prossimi passi).

---

## Che progetto è

Sito pubblico + gestionale per ASD Pedale Bellariese. Next.js 16 (App Router) come server app Docker. Migrazione da Appwrite **completata nel codice**: tutti i moduli leggono/scrivono Firestore con campi **camelCase** solo tramite l'Admin SDK (`src/lib/firebase/firestore.ts`); le security rules sono deny-by-default.

## Cosa è fatto (codice, build Docker verde e CI verde)

### Backend Firebase
- Livello dati completo: `src/lib/firebase/` (admin, auth, firestore, storage, functions, bootstrap, indexes, scheduler), regole e indici pronti al deploy (`firestore.rules`, `storage.rules`, `firestore.indexes.json`).
- Bootstrap all'avvio: segreti interni (`cron_secret`, `unsubscribe_secret`, `email_secret`, webhook Telegram/email, chiavi VAPID valide) in `settings/system`.

### Autenticazione
- Login via Identity Toolkit REST + session cookie Admin SDK, registrazione e account operatore via Admin SDK, verifica email e reset password con token HMAC senza stato, MFA TOTP con codici di recupero, primo amministratore da `BOOTSTRAP_ADMIN_EMAIL` già alla registrazione (una sola volta; l'email di verifica non è più richiesta) e accesso automatico dopo la registrazione.

### Funzionalità ristabilite su Firestore
- Tutte le ~30 Server Actions (soci, certificati, tesseramenti, vestiario, eventi, comunicazioni, contenuti, sponsor, messaggi, utenti/ruoli, impostazioni, import, segreti, cron).
- Cron e promemoria su Cloud Scheduler: l'app crea/aggiorna da sola il job `pedale-cron`; promemoria (certificati, tessere, campagne, compleanni) su campi camelCase con deduplica in `reminder_dispatches`.
- Certificati e documenti su Storage privato: upload, verifica segreteria, download privato via `/api/documenti` con controllo proprietario/permesso e log audit.
- Webhook email (SendGrid provider principale, rotta condivisa `/api/webhooks/brevo?token=…` che gestisce anche gli eventi Brevo), Telegram e push allineati ai campi camelCase.
- Import soci CSV/XLSX + ZIP su Firestore camelCase: anteprima, conferma dal lotto, riconoscimento per codice fiscale/email, pulizia reale dei file temporanei.
- Identità visiva ufficiale PB (palette, logo pixelato, sponsor) già applicata, mantenuta nella migrazione.

### Documentazione allineata
`AGENTS.md`, `CLAUDE.md`, `HANDOFF.md` (questo file), `docs/STATUS.md`, `docs/DATA_MODEL.md`, `docs/OPERATIONS.md`, `docs/ROADMAP.md`.

---

## Cosa MANCA — lato agente (codice)

- **Verifica a runtime** di tutto ciò che richiede le chiavi del club (non provabile finché non sono attive).
- La passata di coerenza camelCase è chiusa (2026-12-19): `gdpr.ts`, `audit.ts`, `rate-limit.ts`, dashboard, elenco soci, tesseramenti, vestiario, eventi, sponsor, utenti, comunicazioni, news/eventi sito e `Cards.tsx` sono tutti su campi camelCase. Restano snake_case per scelta: i nomi degli input dei form e le chiavi dei documenti `settings` e del JSON `prefs`.
- Test unitari da eseguire in locale con `npm run test` (in CI passano a ogni push; in questo ambiente senza shell non sono mai stati eseguiti direttamente).

## Cosa MANCA — lato club (operazioni, bloccanti per tutto il resto)

| # | Azione | Dove | Blocco |
|---|--------|------|--------|
| 1 | **Deploy regole e indici**: Impostazioni → Sistema → «Distribuisci regole e indici» (usa le credenziali Admin; al service account servono i ruoli **Firebase Rules Admin** e **Cloud Datastore Index Admin**, oppure **Firebase Admin**). Alternative: workflow GitHub «Deploy regole Firebase» o `npx firebase-tools deploy` | Gestione, o GitHub/Firebase CLI | Nessun accesso ai dati in produzione |
| 2 | **Chiavi nell'hosting**: `NEXT_PUBLIC_FIREBASE_*`, `FIREBASE_ADMIN_PROJECT_ID` / `FIREBASE_ADMIN_CLIENT_EMAIL` / `FIREBASE_ADMIN_PRIVATE_KEY`, `FIREBASE_STORAGE_BUCKET`, `APP_URL`, `BOOTSTRAP_ADMIN_EMAIL`; poi `SENDGRID_API_KEY` (+ mittente) e `TELEGRAM_BOT_TOKEN` | variabili d'ambiente dell'hosting (le schede chiave le crea l'app) | App non configurata: build ok ma tutto il backend spento |
| 3 | **Nuova pubblicazione** dopo aver inserito le chiavi (Run, o Publish in Project Details per il link pubblico) | hosting | Le chiavi arrivano all'app solo alla prossima pubblicazione |
| 4 | **Primo admin**: registrazione con `BOOTSTRAP_ADMIN_EMAIL` (l'accesso è automatico, senza email di verifica) | `/registrati` | Nessun accesso a `/gestione` |
| 5 | **Attivazione**: «Distribuisci regole e indici», «Distribuisci / aggiorna cron», «Allinea tutti i servizi», «Esegui ciclo ora» (Impostazioni → Sistema); collegamento bot Telegram; import dati reali | Gestione | Promemoria e comunicazioni non attivi |
| 6 | **Verifica**: «Esegui verifica» in Messa in esercizio tutto verde; provare login reale, MFA, upload/download certificato, arrivo dei promemoria | Gestione | Certificazione finale del passaggio |
| 7 | **Backup**: piano Free senza backup automatico — salvare `/api/export/completo` e i file del bucket; provare il ripristino su un progetto di prova | operazione periodica | Sicurezza dei dati |

La guida passo-passo per il club è in `attivazione-firebase.md` (ambiente di lavoro dell'agente) e in `docs/OPERATIONS.md`.

---

## Come diventare amministratore (dopo i punti 1–4)

1. Registrarsi su `/registrati` con l'email di `BOOTSTRAP_ADMIN_EMAIL`: il ruolo Amministratore viene assegnato già alla registrazione (una sola volta, se non esistono altri admin) e la registrazione fa l'accesso automatico in `/gestione`, senza aspettare l'email di verifica.
2. Se attivata l'MFA da Gestione → Sicurezza MFA (non serve l'email verificata), al login successivo compare la challenge su `/mfa`.

---

## Pull request

- **Unite**: #4, #5, #6, #7 e #8 (2026-12-19/20, vedi «Unioni fatte» sopra).
- **Aperta**: la pull request «Regole e messa in esercizio» (deploy delle regole dall'app, verifica che legge Scheduler e regole attive, chiavi `settings/system` allineate a snake_case). Unione a cura del club; dopo l'unione aggiornare la copia locale (`git switch main && git pull github main`).

---

## Comandi utili

```bash
npm run typecheck
npm run test
npm run build

# Deploy manuale delle regole (di norma non serve: si fa dall'app)
npx firebase-tools deploy --only firestore:rules,firestore:indexes,storage:rules

# Salute dell'app
curl "$APP_URL/api/health"
```

Non dichiarare di aver eseguito comandi non eseguiti: segnalare sempre cosa non è stato verificato.

---

## File chiave per orientarsi

| Area | File |
|------|------|
| Schema canonico | `src/lib/firebase/indexes.ts`, `firestore.indexes.json`, `firestore.rules`, `storage.rules` |
| Accesso dati | `src/lib/firebase/firestore.ts`, `src/lib/firebase/admin.ts` |
| Auth e permessi | `src/lib/firebase/auth.ts`, `src/lib/mfa.ts`, `src/lib/permissions.ts` |
| Cron e promemoria | `src/lib/firebase/scheduler.ts`, `src/lib/reminders.ts`, `src/app/api/cron/run/route.ts` |
| Storage documenti | `src/lib/firebase/storage.ts`, `src/app/api/documenti/route.ts` |
| Notifiche | `src/lib/notifications.ts`, `src/lib/sendgrid.ts`, `src/app/api/webhooks/brevo/route.ts` |
| Import | `src/lib/import.ts`, `src/lib/import-parse.ts` |
| Messa in esercizio | `src/lib/setup-check.ts`, `src/app/gestione/messa-in-esercizio/page.tsx` |
| Server Actions | `src/app/actions.ts` |
| Documentazione | `docs/STATUS.md`, `docs/DATA_MODEL.md`, `docs/OPERATIONS.md`, `docs/ROADMAP.md`, `AGENTS.md` |

---

## Unioni fatte

- PR #4 «Regole e bootstrap» (`0dcdbf8`), PR #5 «Cron e promemoria» (`64be3dc`), PR #6 «Certificati e documenti» (`34571fd`), PR #7 «Webhook, Telegram, push e import soci» (`412363a`) sono tutte su `main` (2026-12-19), CI verde, rami rimossi.

---

## Prossimi passi per l'agente successivo

1. Far unire la PR #8 «Coerenza camelCase» (GDPR, audit, rate limit, pagine residue) al club.
2. Quando il club ha fatto i punti 1–4: guidare l'attivazione (punti 5–6) e verificare sul vivo ogni funzione, poi chiudere la milestone «Regole e messa in esercizio» e la Fase 0.
3. Solo dopo: nuove funzionalità (check-in eventi QR, campi personalizzati evento, feed ICS/RSS, consegne vestiario — vedi `docs/ROADMAP.md` Fasi successive).
