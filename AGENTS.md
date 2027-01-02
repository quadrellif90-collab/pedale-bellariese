# AGENTS.md — Pedale Bellariese

Guida operativa per agenti AI che lavorano su questo repository. Leggere prima di modificare.

## Cos'è il progetto

Sito pubblico + gestionale per ASD Pedale Bellariese. Next.js 16 (App Router) come server app Docker standalone; **Supabase** per Authentication, database Supabase e Cloud Scheduler; **archivio file su API S3** (Supabase Storage, bucket privato in regione UE) per media e documenti. SendGrid, Telegram Bot API e Web Push VAPID per le comunicazioni. La migrazione da Appwrite è completata nel codice, con migrazione dei file legacy da valutare separatamente: vedi `docs/STATUS.md` per ciò che resta da verificare e `docs/ROADMAP.md` per i prossimi passi.

## Regole non negoziabili

0. **Capacità dell'agente**: usare sempre tutti i tool, gli agenti, i sub-agent (Task), le skill e i server MCP/plugin disponibili in Kilo, valutando per ogni task quali siano pertinenti (es. skill, Context7 per API di librerie, agenti specializzati, test, build) prima di agire. Le regole del repository e le richieste dell'utente restano prioritarie.

1. **Schema canonico**: `src/lib/data/collections.ts` (elenco canonico delle collezioni in `COLLECTIONS`; dettaglio in `docs/DATA_MODEL.md`) + `supabase/migrations (indici)` e regole database Supabase in `supabase/migrations (RLS)`. I file non hanno regole Supabase: accesso server-side tramite `src/lib/object-storage.ts` (API S3), media soltanto via `/api/media`, documenti privati via `/api/documenti` con autorizzazione e audit. Ogni modifica a collezioni/campi/indici va riportata in `docs/DATA_MODEL.md`. I documenti database Supabase usano campi **camelCase** (i form continuano a usare nomi snake_case); date "di calendario" sono stringhe `YYYY-MM-DD`. Non cancellare collezioni o campi senza una migrazione dati esplicita e un backup.
2. **Accesso ai dati**: le pagine e le Server Actions leggono/scrivono database Supabase **solo con l'Admin SDK** (`src/lib/data/db.ts`) tramite il cookie di sessione Supabase (`fb_session`); il client usa l'SDK Supabase solo per autenticarsi (`src/lib/supabase/config.ts`) e per il service worker push. Le security rules sono deny-by-default: non sostituire i controlli di permesso con regole permissive.
3. **Permessi**: ogni pagina di gestione usa `requireStaffPage(permission)`; ogni Server Action di gestione usa `requirePermission(permission)`. I permessi sono in `src/lib/permissions.ts`. Un ruolo custom senza `admin.access` non entra in `/gestione`.
4. **Segreti**: solo variabili d'ambiente dell'hosting (`SUPABASE_SECRET_KEY`, `S3_*`, `SENDGRID_API_KEY`, `TELEGRAM_BOT_TOKEN`, ...). Mai scrivere segreti nel repo o in chat. Le chiavi S3 dell'archivio file restano sul server. I segreti interni (cron, webhook Telegram, webhook email, chiavi VAPID) sono generati dal bootstrap e salvati nel documento `settings/system`.
5. **Portabilità**: progetto, regione Supabase, endpoint/bucket dell'archivio file, schedule e URL si leggono dalle variabili d'ambiente (`src/lib/deploy-config.ts`, `src/lib/storage-config.ts`); non introdurre nomi di hosting o URL cablati.
5. **`src/app/actions.ts`**: file `"use server"`; può esportare solo funzioni async. Tutte le azioni sono già lì: riusare e non duplicare. Le pagine sono Server Components; `export const dynamic = "force-dynamic"` resta su layout e pagine.
6. **Date/finestre**: nel DB in UTC ISO; input `datetime-local` convertiti con `localInputToIso` e visualizzati con `isoToLocalInput`/`formatDateTime` (Europe/Rome). Le date di nascita/scadenza sono stringhe `YYYY-MM-DD` (`todayInRome`, `addDays`, `diffDays`).
7. **Importi**: interi in centesimi (`*_cents`), input utente con `parseEuroToCents`, visualizzazione con `euro`.
8. **Comunicazioni**: passare da `src/lib/notifications.ts` (coda `messages`/`message_deliveries`, processo `processQueue`). Non inviare email/Telegram/push direttamente dalle pagine. Il marketing è solo email, richiede consenso e link di disiscrizione.
9. **Documenti sanitari**: namespace `documents/` privato; download solo via `/api/documenti` con controllo proprietario/permesso e log audit. Non rendere mai pubblico un certificato. Le chiavi Supabase Storage legacy non passano dal proxy e non sono migrate automaticamente.
10. **Dopo ogni modifica**: aggiornare `docs/STATUS.md` e, se cambia il modello dati, `docs/DATA_MODEL.md`. Tipi TypeScript e docs devono restare coerenti con lo schema.

## Come lavorare su GitHub (workflow)

Repository GitHub: `quadrellif90-collab/pedale-bellariese` (remote `github`, ramo `main`).

1. **Leggi prima**: `docs/ROADMAP.md` (cosa fare e in che ordine) e `docs/STATUS.md` (cosa è fatto, cosa manca, cosa non è stato verificato). Le voci `[ ]` della roadmap sono il lavoro da prendere; le fasi si aprono solo se la precedente è chiusa. La Fase 0 dipende dal club (chiavi e primo Run): non si può completare da qui.
2. **Ramo e pull request**: lavora su un ramo `feat/...`, `fix/...` o `docs/...` e apri una pull request verso `main`; non pubblicare direttamente su `main`. Un ramo per obiettivo, una PR per revisione.
3. **Commit**: messaggio in italiano, prima riga breve che dice cosa cambia («Aggiunge la pagina Messa in esercizio»), corpo se serve spiegare il perché. Un commit per un cambiamento coerente; niente segreti, `.env` o file di build.
4. **CI**: `.github/workflows/ci.yml` esegue `npm ci` (lockfile committato), `npm run typecheck`, `npm run test` e `npm run build` a ogni push e pull request. La PR si unisce solo con CI verde. **Attenzione**: su repository privata GitHub Actions consuma minuti a pagamento; se il job non parte per fatturazione («The job was not started because recent account payments have failed or your spending limit needs to be increased»), il piano va sistemato in GitHub → Settings → Billing, oppure i controlli si eseguono in locale (`npm run typecheck && npm run test && npm run build`). Su repository pubblica Actions è gratuito.
5. **Preview**: pubblica la build/anteprima dell'app (preview del progetto o container Docker) e riporta l'esito nella PR. Se la preview non è disponibile, dichiaralo nella PR invece di ometterlo.
6. **Chiusura di un lavoro**: spunta la voce in `docs/ROADMAP.md`, aggiungi la riga in `docs/STATUS.md` (cosa è fatto, cosa resta da provare) e, se cambia il modello dati, aggiorna `docs/DATA_MODEL.md`. Non dichiarare verifiche non eseguite: scrivi cosa non hai potuto provare.
7. **Chiavi**: mai nel repository; solo variabili d'ambiente dell'hosting (vedi `docs/OPERATIONS.md` e `docs/MIGRATION.md`). La Fase 0 la completa l'agente con la sessione del club nel browser condiviso: può operare la Console Supabase, i ruoli IAM e i pulsanti del gestionale al posto del club. Al club restano solo i segreti che l'agente non vede (i valori delle schede chiave) e le decisioni di piano (per esempio Blaze). La pagina Gestione → Messa in esercizio (`src/lib/setup-check.ts`, `src/lib/setup.ts`) mostra cosa è pronto e cosa manca. Per il primo amministratore non serve più l'email verificata: il ruolo si assegna alla registrazione con l'email di `BOOTSTRAP_ADMIN_EMAIL` (una sola volta, se non esistono altri admin) e la registrazione fa anche l'accesso automatico.
8. **Prima di consegnare**: build passata, `docs/STATUS.md` aggiornato, una riga che dice cosa manca o non è verificato.

## Mappa rapida

| Area | File |
| --- | --- |
| Schema e bootstrap | `src/lib/data/collections.ts`, `src/lib/supabase/bootstrap.ts`, `src/lib/supabase/documents.ts` |
| Configurazione portabile | `src/lib/deploy-config.ts`, `.env.example`, `docs/MIGRATION.md` |
| Auth e permessi | `src/lib/auth.ts`, `src/lib/permissions.ts` |
| Dominio puro | `src/lib/domain.ts`, `src/lib/utils.ts` |
| Notifiche e coda | `src/lib/notifications.ts` |
| Promemoria | `src/lib/reminders.ts` |
| Import | `src/lib/import.ts` |
| GDPR export/anonimizzazione | `src/lib/gdpr.ts`, `src/app/api/export/socio/route.ts`, `src/app/api/export/completo/route.ts` |
| Rate limiting | `src/lib/rate-limit.ts` |
| Messa in esercizio (Fase 0) | `src/lib/setup-check.ts`, `src/lib/setup.ts`, `src/app/gestione/messa-in-esercizio/page.tsx` |
| Segreti di sistema | `src/lib/supabase/bootstrap.ts` (`seedSystemSecrets`), rotazione in `src/app/actions.ts` |
| Allineamento servizi | `src/lib/services-sync.ts` (orchestrazione), `src/lib/services-check.ts` (stati puri), `src/lib/brevo.ts` (API webhook Brevo), `src/lib/webhook-sync.ts` (eventi e URL) |
| MFA TOTP | `src/lib/mfa.ts`, `src/app/(auth)/mfa/page.tsx`, `src/app/gestione/sicurezza/page.tsx` |
| Contenuti pubblici | `src/lib/content.ts`, `src/lib/defaults.ts` |
| CSP e proxy | `src/proxy.ts`, `src/lib/csp.ts`, `src/app/api/csp-report/route.ts` |
| Server Actions | `src/app/actions.ts` |
| API | `src/app/api/**` |
| PWA e push client | `public/sw.js`, `public/manifest.webmanifest`, `src/components/client/*` |

## Flusso richieste utile

- **Nuova pagina pubblica**: `src/app/(sito)/...`, usa `getSiteSettings`/`getPublishedNews`/`getPublishedEvents` (gestiscono fallback senza backend).
- **Nuovo campo socio**: aggiungi il campo nei documenti `members` (camelCase, opzionale), campo in `saveProfileAction` e `adminSaveMemberAction`, UI in area profilo e dettaglio socio, doc.
- **Nuovo permesso**: aggiungi in `PERMISSIONS`, assegna ai preset in `ROLE_PRESETS`, proteggi pagine/azioni con `requireStaffPage`/`requirePermission`, aggiorna docs.
- **Nuovo canale di notifica**: aggiungi tipo in `ChannelKey`, gestisci in `shouldDeliver`/`queueDeliveriesForRecipients`/`deliverOne`, UI composer.
- **Nuovo job periodico**: aggiungi funzione in `reminders.ts` o modulo dedicato e richiamala in `/api/cron/run`; usa `reminder_dispatches` per la deduplica.

## Verifica

In questo ambiente può mancare la shell: la verifica minima resta il build dell'app (Docker) e lo smoke test via browser sulla preview. In locale o CI:

```bash
npm run typecheck
npm run test
npm run build
```

Non dichiarare di aver eseguito comandi che non hai potuto eseguire. Segnalare esplicitamente cosa non è stato verificato.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
