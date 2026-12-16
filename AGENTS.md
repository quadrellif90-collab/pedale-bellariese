# AGENTS.md — Pedale Bellariese

Guida operativa per agenti AI che lavorano su questo repository. Leggere prima di modificare.

## Cos'è il progetto

Sito pubblico + gestionale per ASD Pedale Bellariese. Next.js 16 (App Router) come server app portabile (Docker `standalone` o Appwrite Sites); Appwrite Cloud come backend (TablesDB, Auth, Storage, Function cron); Brevo, Telegram Bot API e Web Push VAPID per le comunicazioni. Stack **tutto gratuito**: vincoli del piano Appwrite Free (un solo bucket, cron minimo 60 minuti, pausa dopo una settimana di inattività, niente backup automatici) descritti in `docs/MIGRATION.md`. Prossimi passi pianificati: vedi `docs/ROADMAP.md` (le fasi 0–1 sono la priorità, poi le successive).

## Regole non negoziabili

0. **Capacità dell'agente**: usare sempre tutti i tool, gli agenti, i sub-agent (Task), le skill e i server MCP/plugin disponibili in Kilo, valutando per ogni task quali siano pertinenti (es. skill, Context7 per API di librerie, agenti specializzati, test, build) prima di agire. Le regole del repository e le richieste dell'utente restano prioritarie.

1. **Schema canonico**: `src/lib/appwrite/schema.ts`. Ogni modifica a tabelle/colonne/indici va fatta lì e riportata in `docs/DATA_MODEL.md`. Il bootstrap in `src/lib/appwrite/bootstrap.ts` crea/aggiunge in modo idempotente; non cancellare colonne o tabelle senza una migrazione dati esplicita e un backup.
2. **Nessun accesso diretto dal browser ad Appwrite**: il client usa solo Server Components, Server Actions e route handler. Le tabelle hanno permessi vuoti e si accede con API key dal server. Non introdurre `NEXT_PUBLIC_*` con chiavi segrete o SDK Appwrite client.
3. **Permessi**: ogni pagina di gestione usa `requireStaffPage(permission)`; ogni Server Action di gestione usa `requirePermission(permission)`. I permessi sono in `src/lib/permissions.ts`. Un ruolo custom senza `admin.access` non entra in `/gestione`.
4. **Segreti**: solo variabili d'ambiente dell'hosting (`APPWRITE_API_KEY`, `BREVO_API_KEY`, `TELEGRAM_BOT_TOKEN`, ...). Mai scrivere segreti nel repo. I segreti interni (cron, webhook Telegram, chiavi VAPID) sono generati nel bootstrap e salvati nella tabella `settings` riga `system`.
5. **Portabilità**: endpoint/progetto/database/bucket/Function/URL/cron si leggono dalle variabili d'ambiente (`src/lib/deploy-config.ts`, `src/lib/appwrite/schema.ts`); non introdurre nomi di hosting o URL cablati. Con `APPWRITE_BUCKET_DOCUMENTS=APPWRITE_BUCKET_MEDIA` (default `files`) si usa un **unico bucket** come richiesto dal piano Appwrite Free: documenti privati e immagini pubbliche distinguono per permessi del singolo file.
5. **`src/app/actions.ts`**: file `"use server"`; può esportare solo funzioni async. Tutte le azioni sono già lì: riusare e non duplicare. Le pagine sono Server Components; `export const dynamic = "force-dynamic"` resta su layout e pagine.
6. **Date/finestre**: nel DB in UTC ISO; input `datetime-local` convertiti con `localInputToIso` e visualizzati con `isoToLocalInput`/`formatDateTime` (Europe/Rome). Le date di nascita/scadenza sono stringhe `YYYY-MM-DD` (`todayInRome`, `addDays`, `diffDays`).
7. **Importi**: interi in centesimi (`*_cents`), input utente con `parseEuroToCents`, visualizzazione con `euro`.
8. **Comunicazioni**: passare da `src/lib/notifications.ts` (coda `messages`/`message_deliveries`, processo `processQueue`). Non inviare email/Telegram/push direttamente dalle pagine. Il marketing è solo email, richiede consenso e link di disiscrizione.
9. **Documenti sanitari**: bucket privato dei documenti (per file); download solo via `/api/documenti` con controllo proprietario/permesso e log audit. Non rendere mai pubblico un certificato.
10. **Dopo ogni modifica**: aggiornare `docs/STATUS.md` e, se cambia il modello dati, `docs/DATA_MODEL.md`. Tipi TypeScript e docs devono restare coerenti con lo schema.

## Come lavorare su GitHub (workflow)

Repository GitHub: `quadrellif90-collab/pedale-bellariese` (remote `github`, ramo `main`).

1. **Leggi prima**: `docs/ROADMAP.md` (cosa fare e in che ordine) e `docs/STATUS.md` (cosa è fatto, cosa manca, cosa non è stato verificato). Le voci `[ ]` della roadmap sono il lavoro da prendere; le fasi si aprono solo se la precedente è chiusa. La Fase 0 dipende dal club (chiavi e primo Run): non si può completare da qui.
2. **Ramo e pull request**: lavora su un ramo `feat/...`, `fix/...` o `docs/...` e apri una pull request verso `main`; non pubblicare direttamente su `main`. Un ramo per obiettivo, una PR per revisione.
3. **Commit**: messaggio in italiano, prima riga breve che dice cosa cambia («Aggiunge la pagina Messa in esercizio»), corpo se serve spiegare il perché. Un commit per un cambiamento coerente; niente segreti, `.env` o file di build.
4. **CI**: `.github/workflows/ci.yml` esegue `npm install`, `npm run typecheck`, `npm run test` e `npm run build` a ogni push e pull request (senza `package-lock.json` nel repo non si può usare `npm ci`: se lo aggiungi, aggiorna il workflow). La PR si unisce solo con CI verde. **Attenzione**: su repository privata GitHub Actions consuma minuti a pagamento; se il job non parte per fatturazione («The job was not started because recent account payments have failed or your spending limit needs to be increased»), il piano va sistemato in GitHub → Settings → Billing, oppure i controlli si eseguono in locale (`npm run typecheck && npm run test && npm run build`). Su repository pubblica Actions è gratuito.
5. **Preview**: pubblica la preview sull'hosting scelto (Appwrite Sites o il container Docker) e riporta l'esito nella PR. Se la preview non è disponibile, dichiaralo nella PR invece di ometterlo.
6. **Chiusura di un lavoro**: spunta la voce in `docs/ROADMAP.md`, aggiungi la riga in `docs/STATUS.md` (cosa è fatto, cosa resta da provare) e, se cambia il modello dati, aggiorna `docs/DATA_MODEL.md`. Non dichiarare verifiche non eseguite: scrivi cosa non hai potuto provare.
7. **Chiavi**: mai nel repository; solo variabili d'ambiente dell'hosting (vedi `docs/OPERATIONS.md` e `docs/MIGRATION.md`). La Fase 0 (chiavi, primo avvio, primo admin, backup, dominio) la esegue il club; la pagina Gestione → Messa in esercizio (`src/lib/setup-check.ts`, `src/lib/setup.ts`) mostra cosa è pronto e cosa manca.
8. **Prima di consegnare**: build passata, `docs/STATUS.md` aggiornato, una riga che dice cosa manca o non è verificato.

## Mappa rapida

| Area | File |
| --- | --- |
| Schema e bootstrap | `src/lib/appwrite/schema.ts`, `bootstrap.ts`, `server.ts` |
| Configurazione portabile | `src/lib/deploy-config.ts`, `.env.example`, `docs/MIGRATION.md` |
| Auth e permessi | `src/lib/auth.ts`, `src/lib/permissions.ts` |
| Dominio puro | `src/lib/domain.ts`, `src/lib/utils.ts` |
| Notifiche e coda | `src/lib/notifications.ts` |
| Promemoria | `src/lib/reminders.ts` |
| Import | `src/lib/import.ts` |
| GDPR export/anonimizzazione | `src/lib/gdpr.ts`, `src/app/api/export/socio/route.ts`, `src/app/api/export/completo/route.ts` |
| Rate limiting | `src/lib/rate-limit.ts` |
| Messa in esercizio (Fase 0) | `src/lib/setup-check.ts`, `src/lib/setup.ts`, `src/app/gestione/messa-in-esercizio/page.tsx` |
| Segreti di sistema | `src/lib/appwrite/bootstrap.ts` (`seedSystemSecrets`, `generateSystemSecret`, `deployTickFunction`), rotazione in `src/app/actions.ts` |
| Allineamento servizi | `src/lib/services-sync.ts` (orchestrazione), `src/lib/services-check.ts` (stati puri), `src/lib/brevo.ts` (API webhook Brevo), `src/lib/webhook-sync.ts` (eventi e URL) |
| MFA TOTP | `src/lib/mfa.ts`, `src/app/(auth)/mfa/page.tsx`, `src/app/gestione/sicurezza/page.tsx` |
| Contenuti pubblici | `src/lib/content.ts`, `src/lib/defaults.ts` |
| CSP e proxy | `src/proxy.ts`, `src/lib/csp.ts`, `src/app/api/csp-report/route.ts` |
| Server Actions | `src/app/actions.ts` |
| API | `src/app/api/**` |
| PWA e push client | `public/sw.js`, `public/manifest.webmanifest`, `src/components/client/*` |

## Flusso richieste utile

- **Nuova pagina pubblica**: `src/app/(sito)/...`, usa `getSiteSettings`/`getPublishedNews`/`getPublishedEvents` (gestiscono fallback senza backend).
- **Nuovo campo socio**: aggiungi colonna in `schema.ts` (opzionale, `required: false`), campo in `saveProfileAction` e `adminSaveMemberAction`, UI in area profilo e dettaglio socio, doc.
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
