# HANDOFF — Pedale Bellariese (ASD)

**Aggiornato al 2026-12-27.** Punto di ripresa sintetico per chi continua il lavoro. Lo stato dettagliato e le verifiche aperte sono in [`docs/STATUS.md`](docs/STATUS.md); l'architettura reale in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Cos'è il progetto

Sito pubblico + gestionale per ASD Pedale Bellariese. Next.js 16 App Router come server app Docker `standalone`; Supabase Authentication e Cloud database Supabase con accesso solo server-side (Admin SDK, regole deny-by-default); archivio oggetti compatibile S3 (Supabase Storage, bucket privato) per `media/`, `documents/` e `backups/`; email SendGrid/Brevo/Resend; Telegram e Stripe opzionali; Web Push VAPID; cron e keepalive GitHub Actions (Cloud Scheduler opzionale).

Non ci sono più dipendenze Appwrite nel runtime. Supabase Postgres/Auth/Realtime/Edge Functions sono uno scaffold diagnostico non usato per i dati del club; l'unico uso attivo di Supabase è Storage tramite API S3.

## Ripartire

```bash
git fetch github
git switch main
npm ci
npm run typecheck && npm run test && npm run build
```

- Remoto Git: `github` (non `origin`). Ramo `main`; un ramo `feat/...`, `fix/...` o `docs/...` per obiettivo, una PR verso `main`, commit in italiano, CI verde prima dell'unione.
- `.github/workflows/ci.yml` esegue `npm ci`, `typecheck`, `test` e `build`; `.github/workflows/cron.yml` e `keepalive.yml` usano `CRON_SECRET` e la variable `APP_URL` di GitHub Actions.
- `.env.example` elenca le variabili; i valori pubblici di default sono in `src/lib/project-defaults.ts`, i segreti stanno solo nell'hosting (o in `settings/system` per i segreti interni generati dal bootstrap). Non scrivere segreti in documenti, file o chat.

## Cosa è completo nel codice

- Autenticazione Supabase lato server con sessione `fb_session`, registrazione, verifica email, reset password, primo admin da `BOOTSTRAP_ADMIN_EMAIL`, MFA TOTP applicativa.
- database Supabase con 46 collezioni (`src/lib/data/collections.ts`), regole deny-by-default, indici in `supabase/migrations (indici)`, deploy regole/indici dall'app o dal workflow manuale.
- Sito pubblico, area soci, gestionale completo: soci e certificati, tesseramenti/rate/pagamenti/ricevute/730, vestiario con consegne, eventi con ricorrenze/iscrizioni/check-in/export/stampe, iscrizioni pubbliche con consensi e firma, comunicazioni multi-canale con coda/statistiche/segmenti, mailing, contenuti, import/export, stagioni, verbali, libro soci, guida `/guida` e `/llms.txt`, permessi fail-closed.
- Pagamenti manuali atomici sul residuo con idempotenza e ricevute numerate protette da `receipt_claims`; Stripe Checkout opzionale con webhook idempotente.
- Backup ZIP completo (database Supabase + file) con ripristino guidato, pianificazione e ritenzione ultimi 7; export completo NDJSON.
- Cron unico con code, promemoria, pulizie e backup pianificato; allineamento servizi; Messa in esercizio guidata.

## Cosa resta da verificare a mano

La tabella con priorità P0–P2 e criteri di accettazione è in `docs/STATUS.md` §4. In sintesi:

- **P0**: sessione reale staff/socio sui flussi recenti; invio email reale e dominio verificato (Resend è configurato senza dominio verificato; SendGrid/Brevo non configurati); Stripe con chiavi di test e webhook.
- **P1**: MFA/reset/verifica, import e documenti reali, backup/ripristino in ambiente isolato, cron schedulato/keepalive, smoke del deploy produzione, CSP `enforce`.
- **P2**: Telegram, Sentry/uptime, dominio proprietario, decisione sullo scaffold Supabase.

## File chiave

| Area | File |
| --- | --- |
| Architettura e stato | `docs/ARCHITECTURE.md`, `docs/STATUS.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md`, `docs/MIGRATION.md` |
| Schema e dati | `docs/DATA_MODEL.md`, `src/lib/data/collections.ts`, `supabase/migrations (RLS)`, `supabase/migrations (indici)` |
| Accesso dati e auth | `src/lib/supabase/documents.ts`, `database.ts`, `auth.ts`, `rest.ts`, `mfa.ts`, `role-permissions.ts` |
| Storage S3 | `src/lib/object-storage.ts`, `storage-config.ts`, `storage-keys.ts` |
| Pagamenti | `src/lib/payment-balance.ts`, `payment-recording.ts`, `receipt-uniqueness.ts`, `stripe*.ts` |
| Comunicazioni e cron | `src/lib/notifications.ts`, `email-payload.ts`, `cron-cycle.ts`, `reminders.ts` |
| Backup | `src/lib/backup.ts`, `backup-server.ts` |
| Sicurezza HTTP | `src/proxy.ts`, `src/lib/csp.ts`, `src/lib/rate-limit.ts`, `next.config.ts` |
| Azioni e API | `src/app/actions.ts`, `src/app/api/**` |
| Operazioni | `docs/OPERATIONS.md`, `.env.example`, `render.yaml`, `Dockerfile` |
