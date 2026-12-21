# HANDOFF — Pedale Bellariese (ASD)

**Data:** 2026-12-21  
**Ramo:** `feat/regole-messa-in-esercizio` su `github` (`quadrellif90-collab/pedale-bellariese`)  
**Backend:** Firebase (Auth con session cookie `fb_session`, Firestore, Cloud Scheduler) + archivio file su API S3 (Supabase Storage)  
**Comunicazioni:** SendGrid (email + event webhook), Telegram Bot API, Web Push VAPID

Fonti di verità: `AGENTS.md` (regole), `docs/STATUS.md` (stato), `docs/DATA_MODEL.md` (schema), `docs/OPERATIONS.md` (operazioni del club), `docs/ROADMAP.md` (prossimi passi).

---

## Che progetto è

Sito pubblico + gestionale per ASD Pedale Bellariese. Next.js 16 (App Router) come server app Docker. Migrazione da Appwrite **completata nel codice**: tutti i moduli leggono/scrivono Firestore con campi **camelCase** solo tramite l'Admin SDK (`src/lib/firebase/firestore.ts`); le security rules sono deny-by-default.

## Funzionalità e stato delle verifiche

La migrazione da Firebase Storage a un archivio compatibile S3 (Supabase Storage) è in corso nel ramo `feat/regole-messa-in-esercizio` (commit `b0cc58c` e successivi). Il build Next.js via preview FreeMilk è riuscito e la CI è verde sul ramo (`typecheck`, `test`, `build`). `package-lock.json` resta non sincronizzata con `package.json`. Nel progetto Supabase collegato il bucket `pedale-bellariese-files` esiste ed è privato, la connessione S3 è attiva e una chiave S3 è stata creata (`pedale-bellariese-app`); le variabili `S3_*` sono registrate nelle chiavi protette ma **senza valori**. Le regole Firestore sono pubblicate e i 16 indici composti sono stati creati dalla Console (in creazione). Non c'è migrazione automatica dei file legacy. I flussi upload/download restano da provare sul runtime.

### Codice già presente prima della migrazione a Supabase Storage

### Backend Firebase
- Livello dati Firebase: `src/lib/firebase/` (admin, auth, firestore, bootstrap, indexes, scheduler), regole Firestore e indici (`firestore.rules`, `firestore.indexes.json`). Storage file ora è gestito da `src/lib/object-storage.ts` (API S3); deploy Firestore-only.
- Bootstrap all'avvio: segreti interni (`cron_secret`, `unsubscribe_secret`, `email_secret`, webhook Telegram/email, chiavi VAPID valide) in `settings/system`.

### Autenticazione
- Login via Identity Toolkit REST + session cookie Admin SDK, registrazione e account operatore via Admin SDK, verifica email e reset password con token HMAC senza stato, MFA TOTP con codici di recupero, primo amministratore da `BOOTSTRAP_ADMIN_EMAIL` già alla registrazione (una sola volta; l'email di verifica non è più richiesta) e accesso automatico dopo la registrazione.

### Funzionalità ristabilite su Firestore
- Tutte le ~30 Server Actions (soci, certificati, tesseramenti, vestiario, eventi, comunicazioni, contenuti, sponsor, messaggi, utenti/ruoli, impostazioni, import, segreti, cron).
- Cron e promemoria su Cloud Scheduler: l'app crea/aggiorna da sola il job `pedale-cron`; promemoria (certificati, tessere, campagne, compleanni) su campi camelCase con deduplica in `reminder_dispatches`.
- Certificati e documenti: upload/download privato via `/api/documenti` con controllo proprietario/permesso e log audit; file attivi nell'archivio S3, non su Firebase Storage.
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
- `package-lock.json` non è sincronizzata con `package.json`: rigenerarla con `npm install` in locale o in CI.

## Cosa MANCA — lato club (operazioni, bloccanti per tutto il resto)

| # | Azione | Dove | Blocco |
|---|--------|------|--------|
| 1 | **Indici composti Firestore**: **fatti in Console il 2026-12-21** (16 indici di `firestore.indexes.json`, con gli stessi campi e ordini, ambito Raccolta). Verificare in Console che siano attivi; «Distribuisci regole e indici» salta quelli già presenti. **Regole Firestore già pubblicate** e identiche al repository. | Console Firebase → Firestore → Indici | Le query con filtro + ordinamento falliscono finché la creazione non finisce |
| 2 | **Archivio file su Supabase Storage**: bucket `pedale-bellariese-files` creato e privato, connessione S3 attiva e chiave `pedale-bellariese-app` creata nel progetto collegato (regione `eu-west-2`, Londra). **Manca l'inserimento dei valori**: `S3_ENDPOINT` e `S3_BUCKET` sono noti, `S3_REGION=eu-west-2`, `S3_ACCESS_KEY_ID` e `S3_SECRET_ACCESS_KEY` si copiano dalla Console (il segreto è mostrato una volta sola). La chiave S3 di Supabase è di progetto (tutti i bucket) e bypassa le RLS. | Console Supabase → Storage → S3 / schede chiavi | Nessun file caricabile o scaricabile |
| 3 | **Chiavi nell'hosting**: cinque `NEXT_PUBLIC_FIREBASE_*` lette dal codice (apiKey, authDomain, projectId, messagingSenderId, appId; valori pubblici in Console → Impostazioni progetto → Generali), `FIREBASE_ADMIN_PROJECT_ID` / `CLIENT_EMAIL` / `PRIVATE_KEY` (con l'intero JSON nella card `PRIVATE_KEY` basta quella), `APP_URL` (per ora l'URL di preview `https://pedale-bellariese-gest-tw36--preview.freemilk.app`), `BOOTSTRAP_ADMIN_EMAIL` (proposta: l'email Google del club); poi `SENDGRID_API_KEY` e `TELEGRAM_BOT_TOKEN` se usati. | schede chiavi / variabili d'ambiente dell'hosting | Senza le chiavi web non si può accedere al gestionale |
| 4 | **Nuova pubblicazione** dopo aver inserito le chiavi (Run, o Publish in Project Details per il link pubblico) | hosting | Le chiavi arrivano all'app solo alla prossima pubblicazione |
| 5 | **Primo admin**: registrazione con `BOOTSTRAP_ADMIN_EMAIL` (l'accesso è automatico, senza email di verifica) | `/registrati` | Nessun accesso a `/gestione` |
| 6 | **Attivazione**: «Distribuisci / aggiorna cron», «Allinea tutti i servizi», «Esegui ciclo ora» (Impostazioni → Sistema); «Distribuisci regole e indici» serve solo se si cambiano regole o indici; collegamento bot Telegram; import dati reali | Gestione | Promemoria e comunicazioni non attivi |
| 7 | **Verifica**: «Esegui verifica» in Messa in esercizio tutto verde; provare login reale, MFA, upload/download certificato, arrivo dei promemoria | Gestione | Certificazione finale del passaggio |
| 8 | **Backup**: piano Free senza backup automatico — salvare `/api/export/completo` e i file del bucket; provare il ripristino su un progetto di prova | operazione periodica | Sicurezza dei dati |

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
npx firebase-tools deploy --only firestore:rules,firestore:indexes

# Salute dell'app
curl "$APP_URL/api/health"
```

Non dichiarare di aver eseguito comandi non eseguiti: segnalare sempre cosa non è stato verificato.

---

## File chiave per orientarsi

| Area | File |
|------|------|
| Schema canonico | `src/lib/firebase/indexes.ts`, `firestore.indexes.json`, `firestore.rules` |
| Accesso dati | `src/lib/firebase/firestore.ts`, `src/lib/firebase/admin.ts` |
| Auth e permessi | `src/lib/firebase/auth.ts`, `src/lib/mfa.ts`, `src/lib/permissions.ts` |
| Cron e promemoria | `src/lib/firebase/scheduler.ts`, `src/lib/reminders.ts`, `src/app/api/cron/run/route.ts` |
| File (archivio S3) | `src/lib/object-storage.ts`, `src/lib/storage-config.ts`, `src/lib/storage.ts`, `src/app/api/media/route.ts`, `src/app/api/documenti/route.ts` |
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
