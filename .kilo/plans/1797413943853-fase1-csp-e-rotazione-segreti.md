# Fase 1 — Chiusura: Content-Security-Policy con nonce + rotazione dei segreti di sistema

Obiettivo: chiudere le due voci `[ ]` residue della Fase 1 in `docs/ROADMAP.md`:

1. **Hardening HTTP** — manca la CSP (oggi `next.config.ts` ha solo X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, HSTS).
2. **Gestione segreti di sistema** — sezione in Impostazioni per rigenerare `cron_secret` / secret dei webhook con avviso di ridistribuzione della Function.

Solo così la Fase 2 si può aprire (regola della roadmap: una fase parte solo se la precedente è chiusa).

## Contesto verificato (non assunto)

- Nessuno script di terze parti: grep su `<script`, `next/script`, `@import`, `fonts.googleapis`, `cdn.` → **0 risultati**. Font self-hosted via `@fontsource`.
- Unico HTML non fidato: `renderMarkdown()` in `src/lib/utils.ts` fa `escapeHtml` prima di tutto (coperto da `tests/utils.test.ts`), consumato da `Markdown` in `src/components/ui.tsx`.
- Immagini solo da bucket `media` su Appwrite: `mediaUrl()` = `${APPWRITE_ENDPOINT}/storage/buckets/media/files/<id>/view` (`src/lib/appwrite/server.ts:227`).
- Service worker `public/sw.js` serve **solo** push + click, nessuna cache (`self.addEventListener("fetch", () => {})`).
- Tutte le pagine sono `force-dynamic`; root layout `src/app/layout.tsx` lo imposta globalmente. Nessuna pagina statica → il nonce non rischia di rompere HTML prerenderizzato.
- Segreti in `settings/system`, generati in `src/lib/appwrite/bootstrap.ts:288-309`:
  - `cron_secret` → check header `/api/cron/run` **e** chiave HMAC dei link di disiscrizione (`${cron_secret}::unsub` in `src/lib/notifications.ts:94` e `src/app/actions.ts:606`).
  - `telegram_webhook_secret` → `setWebhook` secret_token (`src/lib/notifications.ts:226-242`).
  - `brevo_webhook_secret` → `?token=` nell'URL incollato a mano in Brevo (`src/app/api/webhooks/brevo/route.ts:19`).
  - `vapid_public_key` / `vapid_private_key` → firma push; **ogni** riga `push_subscriptions` è legata al server key.
- `deployTickFunction()` calcola `codeHash` da `TICK_FUNCTION_CODE + baseUrl` (`bootstrap.ts:489-496`): ruotare `cron_secret` **non** forzerebbe il redeploy → la Function resterebbe col vecchio `CRON_SECRET`.

## Decisioni prese

- **CSP nonce per request** in un nuovo `src/proxy.ts` (convenzione Next 16; `middleware.ts` è deprecato). Nessun `'unsafe-inline'` in `script-src`.
- **Modalità a due stadi** con variabile `CSP_MODE`:
  - `report-only` (default iniziale): header `Content-Security-Policy-Report-Only` + `report-uri /api/csp-report`.
  - `enforce`: header `Content-Security-Policy`.
  Si passa a `enforce` solo dopo aver visto zero violazioni reali su preview.
- **Segreti ruotabili**: cron, Telegram webhook, Brevo webhook. **VAPID resta sola lettura** (la rotazione invaliderebbe tutte le sottoscrizioni push).
- **Separazione del segreto di firma disiscrizione**: introdurre `unsubscribe_secret` in `settings/system`, così ruotare `cron_secret` non invalida i link già spediti. Firma con il nuovo; in verifica accettare **anche** il legacy `${cron_secret}::unsub`.

## Task

### A. CSP con nonce

1. **Nuovo `src/lib/csp.ts`** (logica pura, testabile senza DOM):
   - `buildNonce(): string` — `crypto.getRandomValues(new Uint8Array(16))` convertito in base64 **senza** `node:crypto` e **senza** `Buffer` (il proxy può girare su runtime edge).
   - `buildCsp(opts: { nonce: string; endpoint?: string; mode: "report-only" | "enforce"; isDev: boolean }): string`.
   - Direttive: `default-src 'self'`; `script-src 'self' 'nonce-<n>' 'strict-dynamic'` (+ `'unsafe-eval'` solo se `isDev`); `style-src 'self' 'nonce-<n>'`; `img-src 'self' data: blob:` + origin di `APPWRITE_ENDPOINT` (derivato con `new URL(endpoint).origin`, opzionale); `font-src 'self'`; `connect-src 'self'`; `worker-src 'self'`; `manifest-src 'self'`; `frame-src 'none'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `frame-ancestors 'self'` (coerente con l'attuale `X-Frame-Options: SAMEORIGIN`); `upgrade-insecure-requests` **solo** quando `isDev === false`; `report-uri /api/csp-report` in modalità report-only.
   - Normalizzare l'header (`.replace(/\s{2,}/g, " ").trim()`) come da doc Next.
2. **Nuovo `src/proxy.ts`**: export `proxy(request: NextRequest)`, matcher che esclude `api`, `_next/static`, `_next/image`, `favicon.ico` e le richieste di prefetch (`next-router-prefetch`, `purpose: prefetch`), come da guida ufficiale. Genera nonce, imposta `x-nonce` **e** l'header CSP sui request headers (così Next applica il nonce da solo), ricopia l'header sulla response. Legge `CSP_MODE` (default `report-only`).
3. **Nuovo `src/app/api/csp-report/route.ts`**: `POST`, nessuna auth (i report arrivano dal browser), `runtime = "nodejs"`, body limitato, rate limit con `rateLimit()` di `src/lib/rate-limit.ts` su chiave `csp:<ip>`, log troncato (max ~500 caratteri) di `document-uri`, `violated-directive`, `blocked-uri`. **Nessun PII**, nessuna scrittura su Appwrite.
4. **`next.config.ts`**: lasciare gli header attuali; aggiungere solo un commento che la CSP è nel proxy. Non duplicare `Content-Security-Policy` qui (due header CSP si intersecano e rompono il debug).
5. **`.env.example`**: aggiungere `CSP_MODE=report-only` fra le variabili non segrete, con commento.

### B. Segreti ruotabili

6. **`src/lib/appwrite/bootstrap.ts`**:
   - In `seedSettings`, generare anche `system.unsubscribe_secret = randomToken(24)` se assente (accanto a `cron_secret`).
   - Estrarre un helper `seedSystemSecrets(system, warnings)` per riusare la generazione in rotazione, evitando duplicazione.
   - Includere il `cronSecret` nel calcolo di `codeHash` (oggi solo codice + `baseUrl`), così la rotazione forza il redeploy: `update(TICK_FUNCTION_CODE).update(baseUrl).update(cronSecret)`.
   - `deployTickFunction(opts: { force?: boolean } = {})`: se `force` è vero, salta il ritorno anticipato "già aggiornata".
7. **`src/lib/notifications.ts`**:
   - `getSigningSecret()` → usare `system.unsubscribe_secret` con fallback a `${system.cron_secret}::unsub` se manca (retrocompatibilità in fase di bootstrap).
   - Nuova `verifyUnsubscribeToken(memberId, token): Promise<boolean>` che accetta **entrambi** i segreti (nuovo + legacy), così i link già spediti continuano a funzionare.
8. **`src/app/actions.ts`** — tre nuove Server Action, stesso schema delle esistenti (`requirePermission("settings.manage")`, `logAudit`, `revalidatePath`, `redirect` con `ok`/`errore`):
   - `rotateCronSecretAction(fd)`: verifica conferma digitata `RIGENERA`; scrive il nuovo `cron_secret`; chiama `deployTickFunction({ force: true })`; messaggio con l'esito del redeploy; audit `sistema.segreto-ruotato` con `metadata: { secret: "cron" }`.
   - `rotateTelegramWebhookSecretAction(fd)`: stessa conferma; nuovo secret; se `isTelegramConfigured()` ri-esegue `setupTelegramWebhook(await getBaseUrl())`; audit con esito.
   - `rotateBrevoWebhookSecretAction(fd)`: stessa conferma; nuovo secret; **non** tocca Brevo (nessuna API di update webhook); messaggio con il nuovo URL completo da incollare; audit.
   - Le tre azioni **non** devono toccare `vapid_*`.
   - Aggiornare `unsubscribeAction` per usare `verifyUnsubscribeToken` invece del controllo inline su `cron_secret`.
9. **`src/app/gestione/impostazioni/page.tsx`**: nuova card **«Segreti di sistema»** dentro `#sistema`, con, per ogni segreto: nome, stato (`generato` / `mancante`), data ultima rotazione (nuovo campo `system.secrets_rotated_at` come oggetto `{ cron, telegram_webhook, brevo_webhook }`), form con campo di conferma testuale `RIGENERA`, pulsante, e testo d'avviso specifico per ciascuno:
   - cron → «La Function cron viene ridistribuita; i link di disiscrizione già inviati restano validi.»
   - Telegram → «Il webhook viene riconfigurato automaticamente; se il token bot non è impostato va rifatto a mano.»
   - Brevo → «Il vecchio URL smette di funzionare subito: aggiornalo in Brevo → Transactional → Webhook.»
   - VAPID in sola lettura con nota che la rotazione invaliderebbe tutte le sottoscrizioni push e va fatta solo su progetto nuovo.

### C. Documentazione (obbligatoria da AGENTS.md)

10. `docs/STATUS.md`: spuntare le due voci in «Implementato»; in «Non ancora implementato / limiti noti» sostituire «CSP non ancora impostata» con «CSP in modalità report-only su preview; da portare a `enforce` dopo verifica», e aggiungere il limite «rotazione VAPID non prevista da UI».
11. `docs/ROADMAP.md`: spuntare **Hardening HTTP** e **Gestione segreti di sistema**, con una riga sull'esito.
12. `docs/DECISIONS.md`: ADR 13 «CSP con nonce per request in `proxy.ts`» (perché non `'unsafe-inline'`, perché due stadi) e ADR 14 «Rotazione segreti con separazione del segreto di firma disiscrizione» (perché `unsubscribe_secret` separato, cosa si rompe per secret).
13. `docs/OPERATIONS.md`: sezione «Rotazione dei segreti» con la procedura e la tabella di cosa si invalida; aggiungere righe alla tabella «Problemi comuni» (violazioni CSP in console, webhook Brevo 401 dopo rotazione).
14. `docs/ARCHITECTURE.md`: una riga su `src/proxy.ts` nel flusso e nella vista d'insieme.
15. `docs/DATA_MODEL.md`: `settings/system` — aggiungere `unsubscribe_secret` e `secrets_rotated_at`.

### D. Test

16. **`tests/csp.test.ts`** (nuovo, su logica pura): `buildCsp` in modalità `enforce` non contiene `unsafe-inline`; contiene `nonce-<n>`; include l'origin dell'endpoint in `img-src` solo se fornito; include `upgrade-insecure-requests` solo fuori da dev; `'unsafe-eval'` solo in dev; in `report-only` contiene `report-uri`; l'header non contiene newline o doppi spazi; `buildNonce` produce stringhe diverse e base64 valido.
17. Verificare che i test esistenti restino verdi (`tests/utils.test.ts` copre `renderMarkdown`, che ora è la difesa in profondità dietro la CSP).

## Rischi e mitigazioni

| Rischio | Mitigazione |
|---|---|
| Una pagina risulta statica e perde il nonce | Già tutto `force-dynamic`; verificare comunque in build l'assenza di route `○ (Static)` diverse da `_next`/asset |
| `style-src` con solo nonce rompe stili inline | Nessun `style={{}}` nel codice (grep: 0 risultati); se in report-only compaiono violazioni `style-src`, valutare `'unsafe-inline'` **solo** per `style-src` |
| `upgrade-insecure-requests` rompe il dev in http | Direttiva emessa solo con `isDev === false` |
| Rotazione cron invalida i link di disiscrizione già spediti | `unsubscribe_secret` separato + verifica che accetta anche il legacy |
| Rotazione cron senza redeploy della Function | `cron_secret` incluso in `codeHash` + `force: true` |
| Rotazione Brevo silenziosamente inattiva | Avviso esplicito in UI + riga in OPERATIONS + voce nei problemi comuni |
| `Buffer`/`node:crypto` non disponibili nel proxy | Solo Web Crypto in `src/lib/csp.ts` |
| Doppio header CSP (proxy + next.config) | CSP solo nel proxy; commento in `next.config.ts` |

## Validazione (in ordine)

1. `npm run typecheck` — locale/CI.
2. `npm run test` — deve includere i nuovi `tests/csp.test.ts`.
3. `npm run build` — controllare l'output delle route: nessuna pagina HTML statica.
4. Publish preview FreeMilk con `CSP_MODE=report-only` e smoke test: home, news, evento, area soci, gestione, `/gestione/impostazioni`, upload certificato, push subscribe, apertura di un link di disiscrizione da email.
5. **Console del browser**: zero violazioni CSP (o solo quelle attese e annotate). Controllare anche `/api/csp-report` nei log del server.
6. Rotazione dei tre segreti in preview: verificare che la Function si ridistribuisca e passi a `active`, che il webhook Telegram risponda, che il vecchio URL Brevo dia 401 e il nuovo 200.
7. Solo dopo: `CSP_MODE=enforce` in preview, ripetere lo smoke test, poi documentare il passaggio in STATUS.

## Non verificabile in questo ambiente

- Nessuna shell: typecheck/test/build non eseguiti qui; vanno eseguiti in locale o in CI.
- CI GitHub Actions risulta bloccata dalla fatturazione sul repository privato (vedi `docs/STATUS.md`): se il job non parte, i controlli vanno fatti in locale.
- Comportamento reale di Appwrite/Funzione/Telegram/Brevo: solo su preview con le chiavi del club.
- Nessun test E2E browser automatizzato disponibile (Fase 1, voce ancora aperta): la verifica della CSP è manuale.

## Fuori scope

- Portare la CSP a `enforce` in produzione: decisione successiva, dopo i dati di report-only.
- Rotazione delle chiavi VAPID.
- `package-lock.json` / passaggio a `npm ci` in CI e Dockerfile.
- Test Playwright.
- Qualsiasi voce della Fase 2.
