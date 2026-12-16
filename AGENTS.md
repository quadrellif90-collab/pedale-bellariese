# AGENTS.md — Pedale Bellariese

Guida operativa per agenti AI che lavorano su questo repository. Leggere prima di modificare.

## Cos'è il progetto

Sito pubblico + gestionale per ASD Pedale Bellariese. Next.js 16 (App Router) come server app Docker su FreeMilk; Appwrite Cloud come backend (TablesDB, Auth, Storage, Function cron); Brevo, Telegram Bot API e Web Push VAPID per le comunicazioni. Prossimi passi pianificati: vedi `docs/ROADMAP.md` (le fasi 0–1 sono la priorità, poi le successive).

## Regole non negoziabili

1. **Schema canonico**: `src/lib/appwrite/schema.ts`. Ogni modifica a tabelle/colonne/indici va fatta lì e riportata in `docs/DATA_MODEL.md`. Il bootstrap in `src/lib/appwrite/bootstrap.ts` crea/aggiunge in modo idempotente; non cancellare colonne o tabelle senza una migrazione dati esplicita e un backup.
2. **Nessun accesso diretto dal browser ad Appwrite**: il client usa solo Server Components, Server Actions e route handler. Le tabelle hanno permessi vuoti e si accede con API key dal server. Non introdurre `NEXT_PUBLIC_*` con chiavi segrete o SDK Appwrite client.
3. **Permessi**: ogni pagina di gestione usa `requireStaffPage(permission)`; ogni Server Action di gestione usa `requirePermission(permission)`. I permessi sono in `src/lib/permissions.ts`. Un ruolo custom senza `admin.access` non entra in `/gestione`.
4. **Segreti**: solo variabili d'ambiente FreeMilk (`APPWRITE_API_KEY`, `BREVO_API_KEY`, `TELEGRAM_BOT_TOKEN`, ...). Mai scrivere segreti nel repo. I segreti interni (cron, webhook Telegram, chiavi VAPID) sono generati nel bootstrap e salvati nella tabella `settings` riga `system`.
5. **`src/app/actions.ts`**: file `"use server"`; può esportare solo funzioni async. Tutte le azioni sono già lì: riusare e non duplicare. Le pagine sono Server Components; `export const dynamic = "force-dynamic"` resta su layout e pagine.
6. **Date/finestre**: nel DB in UTC ISO; input `datetime-local` convertiti con `localInputToIso` e visualizzati con `isoToLocalInput`/`formatDateTime` (Europe/Rome). Le date di nascita/scadenza sono stringhe `YYYY-MM-DD` (`todayInRome`, `addDays`, `diffDays`).
7. **Importi**: interi in centesimi (`*_cents`), input utente con `parseEuroToCents`, visualizzazione con `euro`.
8. **Comunicazioni**: passare da `src/lib/notifications.ts` (coda `messages`/`message_deliveries`, processo `processQueue`). Non inviare email/Telegram/push direttamente dalle pagine. Il marketing è solo email, richiede consenso e link di disiscrizione.
9. **Documenti sanitari**: bucket privato `documents`; download solo via `/api/documenti` con controllo proprietario/permesso e log audit. Non rendere mai pubblico un certificato.
10. **Dopo ogni modifica**: aggiornare `docs/STATUS.md` e, se cambia il modello dati, `docs/DATA_MODEL.md`. Tipi TypeScript e docs devono restare coerenti con lo schema.

## Mappa rapida

| Area | File |
| --- | --- |
| Schema e bootstrap | `src/lib/appwrite/schema.ts`, `bootstrap.ts`, `server.ts` |
| Auth e permessi | `src/lib/auth.ts`, `src/lib/permissions.ts` |
| Dominio puro | `src/lib/domain.ts`, `src/lib/utils.ts` |
| Notifiche e coda | `src/lib/notifications.ts` |
| Promemoria | `src/lib/reminders.ts` |
| Import | `src/lib/import.ts` |
| GDPR export/anonimizzazione | `src/lib/gdpr.ts`, `src/app/api/export/socio/route.ts` |
| Rate limiting | `src/lib/rate-limit.ts` |
| MFA TOTP | `src/lib/mfa.ts`, `src/app/(auth)/mfa/page.tsx`, `src/app/gestione/sicurezza/page.tsx` |
| Contenuti pubblici | `src/lib/content.ts`, `src/lib/defaults.ts` |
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

In questo ambiente non c'è shell: la verifica minima è il build dell'app (Docker/FreeMilk) e smoke test via browser su preview. In locale o CI:

```bash
npm run typecheck
npm run test
npm run build
```

Non dichiarare di aver eseguito comandi che non hai potuto eseguire. Segnalare esplicitamente cosa non è stato verificato.
