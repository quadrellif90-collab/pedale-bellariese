# Rapporto finale di consolidamento

Aggiornato al **2026-12-28**. Base: commit `4f3d36a` su `main` (2026-12-28), versione applicazione `1.0.0` (`package.json`); il codice applicativo non è cambiato rispetto a `ddb5586`. Il rapporto ricostruisce lo stato dai file, dai test, dalla CI, dalla documentazione e dai controlli di sola lettura disponibili; **non dichiara riuscite le verifiche live non eseguite** e non contiene segreti o URL privati.

Nota sul perimetro: il presente rapporto è documentale. La proposta di PR al §6 descrive il pacchetto di consolidamento già distribuito in più pull request; **non esegue merge, push su `main` né deploy automatico**.

## 1. Sintesi per il proprietario

- **Codice**: le correzioni di consolidamento su permessi, pagamenti e ricevute sono coperte da test unitari e passano typecheck, test e build in CI; la UI PWA è stata corretta e verificata con build anteprima e controlli DOM sulle pagine pubbliche a 430 px e 1280 px.
- **Documentazione**: architettura, stato, roadmap, procedure operative, piano/registro QA e piano/registro backup sono allineati a codice e configurazione. Le bozze di verifica sono in [`docs/QA.md`](QA.md) e [`docs/QA_BACKUP.md`](QA_BACKUP.md).
- **Verifiche live**: restano **bloccate** per mancanza di un ambiente QA isolato e di credenziali di prova; non ci sono prove end-to-end aggiornate dopo il 2026-12-26 né smoke del deploy di produzione sull'ultimo commit. Dettaglio al §5.3 e in [`docs/STATUS.md`](STATUS.md) §4.
- **Rischi principali**: (1) assenza di prova live sui flussi recenti, in particolare pagamenti concorrenti e ripristino su seconda installazione; (2) possibile incoerenza della coppia VAPID dopo un ripristino tra installazioni diverse, emersa dalla lettura di [`src/lib/backup.ts`](../src/lib/backup.ts) e da verificare in QA; (3) limite di 120 MB sullo ZIP ripristinabile non confrontato con il volume reale dei file del club; (4) email reali, Stripe, cron schedulato, CSP `enforce` e deploy produzione non verificati.
- **Misure**: nessuna migrazione dati è stata eseguita. L'unica novità di schema è la collezione `receipt_claims`, creata in transazione e documentata in [`docs/DATA_MODEL.md`](DATA_MODEL.md); il rollback è compatibile (vedi §6).
- **Decisioni del proprietario**: provider/dominio email, attivazione Stripe, dominio proprietario e domini autorizzati, scaffold Supabase, Telegram, Sentry/uptime, passaggio CSP a `enforce`, ambiente QA e correzione o accettazione dei rischi VAPID/120 MB (vedi §5.4).

## 2. Evidenze e limiti dell'ambiente

- **CI** (`.github/workflows/ci.yml`): `npm ci --no-audit --no-fund`, `npm run typecheck`, `npm run test` (Vitest), `npm run build`. Verificata verde sulle pull request di consolidamento fino all'ultimo commit documentale (`4f3d36a`, PR #142); ogni nuova modifica va riletta contro questo rapporto.
- **Build anteprima**: pubblicazione private preview riuscita per l'ultimo stato documentale; nessun errore di build.
- **Controlli DOM di sola lettura** sull'anteprima: pagine pubbliche a 430 px e 1280 px senza overflow orizzontale (home, club, eventi, news, vestiario, contatti, diventa socio, login, registrazione); `/api/health` risponde con `backendConfigured: true`, `storageConfigured: true`, `storageMissing: []`, `components.storage: "ok"`; il probe Firestore ha dato timeout al primo avvio a freddo ed `ok` al controllo successivo.
- **Limiti**: l'anteprima **non è dichiarata come ambiente QA isolato** e non espone progetto/bucket; non è stata usata per scritture, pagamenti o invii. In questo ambiente non c'è shell né accesso diretto a Firestore, bucket, provider email, Stripe, Telegram o dispositivo reale. I test unitari girano in CI senza credenziali esterne.
- **Prove storiche registrate** (non ripetute qui): prova archivio S3 del 2026-12-23; sessioni staff reali fino al 2026-12-26; backup manuale, ripristino dati e backup pianificato del 2026-12-24; cron GitHub eseguito a mano con HTTP 200 il 2026-12-23. Restano valide solo per lo stato di allora.

## 3. Tabella per priorità: stato del piano di consolidamento

Legenda: **Corretto/testato** = codice corretto in questo consolidamento e coperto da test/CI; **Verificato non modificato** = verificato in lettura/test senza modifiche al codice; **Non verificabile** = richiede ambiente o credenziali assenti; **Decisione** = scelta del proprietario.

| Priorità | Rilievo | Categoria | Stato verificato | File modificati | Test | Esito | Rischio residuo |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **P0** | Sessione reale staff e socio sui flussi modificati dal 2026-12-25 al 2026-12-27 (login, pagine recenti, incasso parziale/saldo, ricevuta) | **Non verificabile**; codice pagamenti/ricevute/permessi **corretto e testato** | Codice e test presenti; sessione live dopo il 2026-12-26 non eseguita | `src/lib/payment-balance.ts`, `src/lib/payment-recording.ts`, `src/lib/receipt-uniqueness.ts`, `src/lib/receipt-numbering.ts`, `src/app/actions.ts`, pagine incasso, `src/lib/role-permissions.ts`, `src/lib/firebase/auth.ts` | `tests/payment-balance.test.ts`, `tests/receipt-uniqueness.test.ts`, `tests/receipt-numbering.test.ts`, `tests/role-permissions.test.ts`; CI verde | **Parziale**: copertura automatica ok, live da fare | Alto finché non si esegue una sessione reale: concorrenza Firestore, doppio invio dal browser, sessione scaduta e rollback end-to-end non provati |
| **P0** | Email ai soci e webhook email | **Non verificabile + Decisione** | Codice e test esistenti verificati in lettura; nessuna modifica di codice nel consolidamento | — (documentazione in `docs/OPERATIONS.md`, `docs/QA.md`) | `tests/email-payload.test.ts`, `tests/webhook-sync.test.ts`, `tests/services-check.test.ts`; CI verde | **Non verificato live**: provider Resend presente ma dominio non verificato; SendGrid/Brevo assenti | Email reali non consegnabili a soci esterni; webhook rimbalzi/disiscrizione/aperture non provato; decisione provider/dominio al proprietario |
| **P0** | Stripe Checkout con chiavi di test e webhook | **Non verificabile + Decisione** | Codice e test unitari verificati; chiavi non configurate | — | `tests/stripe.test.ts`; CI verde | **Non verificato live**: nessun pagamento di test eseguito | Pagamento online non provato; rischio configurazione webhook/firma e idempotenza reale; decisione attivazione al proprietario |
| **P1** | MFA TOTP, reset password e verifica email | **Non verificabile** | Codice presente e verificato in lettura; nessuna prova live recente | — | Copertura unitaria esistente; CI verde | **Da fare live** | Enrollment/challenge TOTP, codici di recupero, reset via email e verifica non provati dopo le ultime modifiche |
| **P1** | Import reale, certificati, documenti e autorizzazioni | **Non verificabile** | Codice e test esistenti; nessuna modifica nel consolidamento | — | `tests/import-excel.test.ts`, `tests/import-parse.test.ts`, `tests/import-presets.test.ts`, `tests/storage-keys.test.ts`; CI verde | **Parziale**: prova S3 storica 2026-12-23; flussi reali da rifare | Import con file reali, approvazione certificati e download di documenti altrui (403/404) non verificati sull'ultimo codice |
| **P1** | Collaudo QA dei flussi principali in ambiente isolato | **Documentazione consegnata; esecuzione Non verificabile** | Piano e registro in [`docs/QA.md`](QA.md); prove `QA-01`–`QA-12` tutte `BLOCCATE` | `docs/QA.md`, `docs/OPERATIONS.md`, `docs/STATUS.md`, `docs/ROADMAP.md` | Test unitari citati nel piano; CI verde | **Bloccato**: manca ambiente QA isolato (Firebase + S3, credenziali, casella email) | Esecuzione live da fare; nessun esito simulato |
| **P1** | Backup e ripristino in ambiente isolato | **Documentazione consegnata; esecuzione Non verificabile** | Piano e registro in [`docs/QA_BACKUP.md`](QA_BACKUP.md); prove `QA-BR-01`–`QA-BR-06` tutte `BLOCCATE` | `docs/QA_BACKUP.md`, `docs/OPERATIONS.md`, `docs/STATUS.md`, `docs/ROADMAP.md` | `tests/backup.test.ts`, `tests/export-redact.test.ts`; CI verde | **Bloccato**: mancano due installazioni QA (A/B) e credenziali | Ripristino live non dichiarato riuscito; rischi VAPID e limite 120 MB da verificare (vedi §5.4) |
| **P1** | Cron schedulato, keepalive e Cloud Scheduler | **Non verificabile** | Workflow e cron presenti; esecuzione manuale storica HTTP 200; pianificazione non osservata | — (documentazione in `docs/OPERATIONS.md`) | `tests/deploy-config.test.ts`, `tests/setup-check.test.ts`; CI verde | **Parziale** | Esecuzione oraria automatica, keepalive ogni 5 minuti e Cloud Scheduler non osservati; piano Cloud richiede fatturazione |
| **P1** | Deploy produzione e smoke dell'ultimo commit | **Non verificabile** | CI e build anteprima verdi; nessuno smoke produzione registrato dopo il 2026-12-27 | — (stato in `docs/STATUS.md`) | CI (typecheck/test/build) e build anteprima | **Parziale** | Stato effettivo del servizio di produzione non verificato; monitoraggio esterno assente |
| **P1** | Content-Security-Policy in modalità `enforce` | **Decisione + Non verificabile** | CSP con nonce in `report-only`, collector `/api/csp-report` attivo; nessuna finestra a zero violazioni documentata | — | `tests/csp.test.ts`; CI verde | **Report-only** | Passaggio a `enforce` da fare solo dopo raccolta violazioni reali; rischio regressioni su media/script/push |
| **P2** | Telegram (opzionale) | **Decisione** | Codice presente, token non configurato | — | `tests/services-check.test.ts`, `tests/webhook-sync.test.ts`; CI verde | **Non attivo** | Funzione opzionale non verificata; nessun impatto se il club non lo attiva |
| **P2** | Uptime e Sentry | **Decisione** | `/api/health` e `/api/ping` presenti; nessun DSN/monitor configurato | — | Verifica indiretta in `tests/setup-check.test.ts`; CI verde | **Opzionale non attivo** | Errori di produzione visibili solo nei log dell'hosting e nel registro attività |
| **P2** | Dominio proprietario e domini autorizzati Firebase | **Decisione** | Dominio del club non configurato; URL pubblico gestito da `APP_URL` | — | Test unitari configurazione (`deploy-config.test.ts`, `seo.test.ts`); CI verde | **Opzionale non attivo** | DNS/certificato/Authorized domains/`APP_URL` da verificare se il club vuole il dominio |
| **P2** | Decisione sullo scaffold Supabase | **Decisione** | Client e `/api/supabase/check` presenti; non usati per i dati del club | — | `tests/setup-check.test.ts`; CI verde | **Scaffold da decidere** | Manutenzione/confusione documentale; eventuale rimozione richiede pulizia dipendenze/configurazione e test |

## 4. Correzioni e documentazione del consolidamento

| Priorità | Intervento | File modificati | Test aggiunti / eseguiti | Esito | Rischio residuo |
| --- | --- | --- | --- | --- | --- |
| **P0** | **Permessi personalizzati fail-closed**: distinzione tra configurazione assente, valida vuota ed errore/timeout; preset solo in bootstrap previsto; `permissionsError` e schermata «Permessi non verificabili» | `src/lib/role-permissions.ts`, `src/lib/firebase/auth.ts`, `src/app/gestione/layout.tsx`, `docs/DATA_MODEL.md`, `docs/STATUS.md` | `tests/role-permissions.test.ts` (preset, revoca, errore/timeout, risposte malformate, `withTimeout`); CI verde | **Codice corretto e testato** | Prova live con sessione reale, modifica permessi da UI e Firestore in errore/timeout non eseguita |
| **P0** | **Pagamento atomico sul residuo**: validazione server-side di importo/residuo, stato parziale/pagato, idempotenza `admin_<richiesta>`, una transazione per pagamento e destinazione, moduli senza «Segna come pagato» | `src/lib/payment-balance.ts`, `src/lib/payment-recording.ts`, `src/app/actions.ts`, `src/app/gestione/eventi/[id]/page.tsx`, `src/app/gestione/soci/[id]/page.tsx`, `src/app/gestione/tesseramenti/page.tsx`, `src/app/gestione/vestiario/page.tsx`, `docs/DATA_MODEL.md`, `docs/STATUS.md` | `tests/payment-balance.test.ts` (parziale, saldo, importi invalidi, oltre residuo, già saldato, esente, rate, duplicati, concorrenza, rollback); CI verde | **Codice corretto e testato** | Prova live staff/socio, doppio invio dal browser e Firestore reale non eseguita |
| **P0** | **Unicità ricevute in concorrenza**: vincolo persistente `receipt_claims`, id `rcpt_<sha256>`, retry su collisione, manuale duplicato rifiutato, contatore in transazione, webhook Stripe incluso | `src/lib/receipt-uniqueness.ts`, `src/lib/payment-recording.ts`, `src/lib/payment-balance.ts`, `src/app/api/webhooks/stripe/route.ts`, `src/lib/firebase/indexes.ts`, `docs/DATA_MODEL.md`, `docs/STATUS.md` | `tests/receipt-uniqueness.test.ts` (sequenziale, concorrenza, collisione, retry, duplicati manuali, ricevute esistenti), `tests/receipt-numbering.test.ts`; CI verde | **Codice corretto e testato** | Concorrenza reale Firestore e webhook Stripe simultanei non provati; nuova collezione da creare al primo uso (nessuna migrazione) |
| **P1** | **UI responsive e PWA**: viewport `cover`, aree sicure iOS/Android, header/footer/menu leggibili, campi 16 px/44 px, input data senza overflow, layout auth/area/gestione, home fluida, statistiche 2×2, popover nel viewport, manifest aggiornato e 404 adattata | `src/app/globals.css`, `src/app/layout.tsx`, `public/manifest.webmanifest`, `src/app/(sito)/page.tsx`, `src/app/(sito)/layout.tsx`, `src/app/(auth)/layout.tsx`, `src/app/(auth)/login/page.tsx`, `src/app/(auth)/registrati/page.tsx`, `src/app/area/layout.tsx`, `src/app/gestione/layout.tsx`, `src/app/gestione/tesseramenti/page.tsx`, `src/app/gestione/vestiario/page.tsx`, `src/components/client/ActionsMenu.tsx`, `src/components/client/AdminMobileMenu.tsx`, `src/components/client/MobileMenu.tsx`, `src/components/site/SiteChrome.tsx`, `src/app/not-found.tsx` | Build anteprima; controlli DOM 430×932 e 1280×800 su home e pagine pubbliche (nessun overflow; stats 2×2; menu entro viewport); nessun test browser automatico | **Corretto e verificato con build/DOM** | Aree sicure su dispositivo reale (notch/standalone) e pagine autenticate area/gestione non provate su dispositivo |
| **P1** | **Procedure operative e piani QA**: procedure ripetibili in `docs/OPERATIONS.md`; piani e registri in `docs/QA.md` e `docs/QA_BACKUP.md`; collegamenti in `docs/STATUS.md` e `docs/ROADMAP.md` | `docs/OPERATIONS.md`, `docs/QA.md`, `docs/QA_BACKUP.md`, `docs/STATUS.md`, `docs/ROADMAP.md` | CI (typecheck/test/build) e build anteprima; riferimenti a test unitari | **Documentazione consegnata** | Esecuzione live QA e backup/ripristino bloccata da ambiente/credenziali; procedure non provate end-to-end |
| **P2** | **Architettura, stato e decisioni**: ricostruzione di servizi reali, confini di sicurezza, flussi, stato verificato e backlog senza cambi provider | `docs/ARCHITECTURE.md`, `docs/STATUS.md`, `docs/ROADMAP.md` (e allineamenti `docs/DATA_MODEL.md`/`docs/DECISIONS.md` dove serviti) | CI e build anteprima; revisione di codice/configurazione | **Documentazione consegnata** | Possibili scostamenti futuri se cambiano provider/configurazione; aggiornare a ogni modifica |

## 5. Classificazione richiesta

### 5.1 Corretto e coperto da test/build

- Permessi personalizzati fail-closed (`src/lib/role-permissions.ts`, `src/lib/firebase/auth.ts`, layout gestione) con test dedicati e CI verde.
- Pagamento atomico sul dovuto residuo (`payment-balance.ts`, `payment-recording.ts`, azioni e moduli) con test su regole, concorrenza, idempotenza e rollback.
- Unicità delle ricevute in concorrenza (`receipt-uniqueness.ts`, `receipt_claims`, webhook Stripe) con test su collisioni, retry e ricevute già emesse; `docs/DATA_MODEL.md` aggiornato.
- UI responsive/PWA corretta e verificata con build anteprima e controlli DOM su viewport telefono/desktop per le pagine pubbliche (non è un test automatico browser).
- Documentazione operativa e piani/registri QA e backup prodotti e verificati da CI/build.

### 5.2 Verificato ma non modificato

- Architettura e servizi reali ricostruiti da codice/configurazione (Firebase Auth/Firestore, S3, email, Stripe, cron, backup, logging) senza modifiche a provider o configurazione di produzione.
- Schema canonico, collezioni, regole Firestore deny-by-default e indici compresi e allineati a documentazione; nessuna modifica a regole o indici nel consolidamento (la nuova collezione `receipt_claims` funziona con le regole esistenti perché usata solo via Admin SDK).
- Funzioni pure di backup, formato manifest/NDJSON, ritenzione ultimi 7, fusione segreti e redazione verificate dai test esistenti (`tests/backup.test.ts`, `tests/export-redact.test.ts`).
- Portali e flussi esistenti verificati in lettura nella loro struttura (soci, certificati, tesseramenti, vestiario, eventi, iscrizioni, comunicazioni, contenuti, utenti, impostazioni, guida, audit) e confermati dalla suite Vitest; nessuna prova live nuova dopo il 2026-12-26.
- Evidenze storiche: prova archivio S3 (2026-12-23), sessione staff fino al 2026-12-26, backup/ripristino dati e backup pianificato (2026-12-24), cron GitHub manuale HTTP 200 (2026-12-23).

### 5.3 Non verificabile senza ambiente o credenziali

Queste attività richiedono risorse oggi assenti; i requisiti esatti sono in [`docs/QA.md`](QA.md) §1.1 e [`docs/QA_BACKUP.md`](QA_BACKUP.md) §1.1:

- ambiente QA isolato (progetto Firebase e bucket S3 dedicati), credenziali di prova, casella email controllata e due installazioni per il backup/ripristino;
- collaudo live `QA-01`–`QA-12` (iscrizione pubblica con firma/tutore, email transazionali, notifiche/coda, pagamenti parziali/completi, ricevute, export, 730);
- collaudo live `QA-BR-01`–`QA-BR-06` (backup manuale/pianificato, ritenzione 7, ripristino completo/selettivo, confronto dati/file, segreti);
- sessione reale staff e socio sui flussi del 2026-12-25→27; invio email reale e webhook; Stripe con chiavi di test e webhook; MFA/reset/verifica; import con file reali e download documenti con autorizzazioni; cron schedulato/keepalive e Cloud Scheduler; smoke del deploy produzione; CSP `enforce`; Telegram, Sentry/uptime, dominio proprietario;
- rischi di codice da confermare in QA: **coppia VAPID** (in `src/lib/backup.ts` `vapid_private_key` è preservata dal server ma `vapid_public_key` può essere copiata dal backup su una seconda installazione), **limite 120 MB** sullo ZIP ripristinabile in assenza di limite equivalente in creazione, ripristino non transazionale tra dati e file, account Auth esclusi dal backup.

### 5.4 Decisioni che restano al proprietario

1. **Ambiente QA e credenziali**: fornire progetto Firebase e bucket S3 di prova (due installazioni per il backup) e una casella di posta controllata; senza questi non è possibile chiudere le verifiche live né dichiarare il servizio completo.
2. **Email**: verificare il dominio in Resend e impostare il mittente, oppure passare a SendGrid/Brevo; decidere il mittente ufficiale.
3. **Stripe**: fornire chiavi di test e segreto webhook, provare il pagamento di prova, poi decidere l'attivazione in produzione.
4. **Dominio proprietario**: se il club lo vuole, decidere DNS/dominio, aggiornare `APP_URL` e i domini autorizzati Firebase e ripetere lo smoke.
5. **CSP `enforce`**: decidere quando passare dopo una finestra con zero violazioni reali.
6. **Canali opzionali**: attivare o meno Telegram, Sentry e monitoraggio uptime; scegliere se mantenere o rimuovere lo scaffold Supabase (con eventuale PR dedicata).
7. **Rischi emersi dalla preparazione QA**: decidere se correggere prima del go-live la coerenza VAPID nel ripristino e il limite di 120 MB (o documentarlo come limite operativo), dopo la verifica in ambiente QA.
8. **Deploy**: decidere quando eseguire lo smoke e l'eventuale deploy di produzione; il rapporto non lo fa automaticamente.

## 6. Proposta di PR — Consolidamento

**Titolo proposto**: Consolidamento: permessi fail-closed, pagamenti e ricevute sicure, PWA responsive e documentazione operativa.

**Problema e rischio**
- I permessi personalizzati potevano ripiegare su valori permissivi o concedere privilegi in caso di lettura ruoli/permessi fallita o in timeout.
- Gli incassi manuali potevano registrare pagamenti parziali/saldi in più scritture non atomiche e non erano idempotenti; numeri ricevuta potevano collidere in concorrenza o essere duplicati.
- L'interfaccia PWA aveva problemi di aree sicure, overflow dei campi data, menu e popover fuori viewport, layout non ottimizzato su telefono e desktop.
- Architettura, stato, procedure operative e criteri di verifica non erano documentati in modo ripetibile, lasciando ambiguità su cosa fosse verificato live.

**Soluzione adottata**
- Risoluzione fail-closed dei permessi in `src/lib/role-permissions.ts` e `src/lib/firebase/auth.ts`, con schermata controllata in gestione.
- Pagamento atomico e idempotente in `src/lib/payment-balance.ts` e `src/lib/payment-recording.ts`; moduli aggiornati con `payment_request_id` e importo suggerito dal residuo; validazione server-side del residuo.
- Vincolo persistente `receipt_claims` e retry in `src/lib/receipt-uniqueness.ts`; webhook Stripe allineato.
- Correzione responsive/PWA in CSS, layout, componenti client e manifest.
- Documentazione: `docs/ARCHITECTURE.md`, `docs/OPERATIONS.md`, `docs/QA.md`, `docs/QA_BACKUP.md`, `docs/STATUS.md`, `docs/ROADMAP.md`, `docs/DATA_MODEL.md`.

**Test aggiunti e risultati**
- `tests/role-permissions.test.ts`: preset/bootstrap, configurazione valida vuota, revoca, errore/timeout, risposte malformate; esito in CI verde.
- `tests/payment-balance.test.ts`: pagamento parziale e saldo, importi invalidi/oltre residuo, esenti/rate, idempotenza, concorrenza e rollback; esito in CI verde.
- `tests/receipt-uniqueness.test.ts`: sequenza, concorrenza, collisione con retry, duplicati manuali e ricevute già emesse; esito in CI verde.
- Suite Vitest esistente, `typecheck` e `build` in CI verdi; build anteprima riuscita. I test live restano bloccati (§5.3) e non sono dichiarati passati.

**Migrazioni e rollback**
- **Dati**: nuova collezione `receipt_claims` in `COLLECTIONS` e `docs/DATA_MODEL.md`; nessuna migrazione/backfill e nessun indice nuovo (letture per id). I documenti vengono creati alla prima assegnazione in transazione; l'assenza di documenti preesistenti è compatibile.
- **Pagamenti**: i nuovi incassi dalla gestione usano l'id documento deterministico `admin_<richiesta>` quando arriva `payment_request_id`; i pagamenti esistenti e le relative ricevute restano invariati. Nessun cambio di schema obbligatorio.
- **Permessi**: nessun nuovo campo/collezione; cambia la semantica di lettura (fail-closed) sulle collezioni esistenti `roles`, `role_permissions`, `user_roles`.
- **Rollback**: le correzioni sono suddivise in PR/commit distinti; il revert del codice lascia `receipt_claims` come dati inerti (nessuna cancellazione richiesta) e i pagamenti già emessi restano leggibili. Il revert della UI/manifest non richiede migrazioni. Nessun deploy o merge è eseguito da questo rapporto.

**Limiti e attività manuali ancora aperte**
- Tutte le voci `BLOCCATE` di [`docs/QA.md`](QA.md) e [`docs/QA_BACKUP.md`](QA_BACKUP.md), più le verifiche P0/P1/P2 di [`docs/STATUS.md`](STATUS.md) §4: sessione reale, email/webhook, Stripe, MFA/reset/verifica, import/documenti, cron schedulato, smoke produzione, CSP `enforce`, Telegram/Sentry/dominio.
- Rischi da verificare in QA: coerenza VAPID dopo ripristino, ZIP >120 MB, ripristino non transazionale dati/file, esclusione account Auth, assenza di prova browser automatica e di test su dispositivo reale per aree sicure/pagine autenticate.
- Nessuna modifica a provider, hosting o configurazione di produzione; nessun segreto o URL privato inserito nei documenti.

## 7. Riferimenti

- Stato e criteri: [`docs/STATUS.md`](STATUS.md), [`docs/ROADMAP.md`](ROADMAP.md)
- Architettura e dati: [`docs/ARCHITECTURE.md`](ARCHITECTURE.md), [`docs/DATA_MODEL.md`](DATA_MODEL.md), [`docs/DECISIONS.md`](DECISIONS.md)
- Operazioni: [`docs/OPERATIONS.md`](OPERATIONS.md)
- Piani e registri di collaudo: [`docs/QA.md`](QA.md), [`docs/QA_BACKUP.md`](QA_BACKUP.md)
- Codice e test: `src/`, `tests/`, `.github/workflows/ci.yml`
