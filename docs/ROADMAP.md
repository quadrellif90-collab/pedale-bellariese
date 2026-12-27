# Roadmap — Pedale Bellariese

> **Nota di lettura (2026-12-26).** Le sezioni Wave 0-3 e la Fase M conservano la
> storia delle iterazioni; l'architettura effettiva è descritta in
> `docs/ARCHITECTURE.md` (Firebase Auth/Firestore/Scheduler, archivio S3 Supabase,
> hosting Render Docker). Lo stato verificato e le verifiche manuali ancora aperte
> stanno in `docs/STATUS.md`; i collaudi isolati in `docs/QA-PLAN.md`. Le voci
> `[x]` indicano codice completato, non una verifica operativa già eseguita sul
> vivo: per quella si rimanda a STATUS/QA-PLAN.

## Wave di evoluzione continua (audit 2026-12-22)

Regole: zero drift/downtime, semplificazione prima dell'aggiunta, gate obbligatori
(typecheck/test/build/CI), pubblica solo il verde, verifica live dopo ogni rilascio.
Dettaglio findings in `docs/STATUS.md` (sezione audit). Stato: [ ] da fare, [x] fatto.

### Wave 0 — P0 sicurezza/uptime
- [x] **W0-1 Bootstrap admin**: niente email admin di default nel codice pubblico; bootstrap solo da `BOOTSTRAP_ADMIN_EMAIL` impostata sull'host. DoD: registrazione senza env non crea admin. Rollback: revert.
- [x] **W0-2 `/api/supabase/check` protetta**: solo staff con `settings.manage`. DoD: anonimo 401/403 sul vivo. Rollback: revert.
- [x] **W0-3 APP_URL fail-closed**: in produzione i link token non derivano mai dall'header host. DoD: host falso non cambia i link. Rollback: revert.
- [x] **W0-4 Lockfile + `npm ci` + Dependabot**: build riproducibili, audit eseguibile. DoD: CI/Docker con `npm ci` verdi. Rollback: revert.

### Wave 1 — P1 core UX e affidabilita
- [x] **W1-1 Area soci raggiungibile + seed ruoli** (fatti 2026-12-22) **+ permessi a fonte unica** (revoca efficace, resta).
- [x] **W1-2 Identita**: aggancio scheda solo a email verificata; token con scopo/monouso; reset revoca sessioni + rate limit.
- [x] **W1-3 Export senza segreti MFA/token; MFA con re-autenticazione.**
- [x] **W1-4 Cache pagine pubbliche** (resta) **+ `loading.tsx`/`error.tsx` in italiano** (fatti 2026-12-22). *2026-12-24: `loading.tsx` di radice rimosso per il 404 corretto (W2-8), letture pubbliche resilienti; cache condivisa dei contenuti in `src/lib/content-cache.ts` con TTL e invalidazione immediata dai salvataggi (`src/lib/content.ts`), stato di accesso dell'header spostato lato client (`/api/sessione`, `SiteSession`): home, news, eventi e le altre pagine pubbliche non leggono Firestore a ogni visita; restano dinamiche per la CSP con nonce.*
- [x] **W1-5 Contrasto token (cyano-dark su chiaro, pavimento /65) + label associate.**
- [x] **W1-6 Sostituire `xlsx`** (resta)**, rimuovere `zod`/`@sendgrid/mail` inutilizzati** (fatto)**, patch Next/AWS** (resta).
- [x] **W1-7 Health reale + uptime/Sentry gratuiti.**

### Wave 2 — P2 semplificazione/upgrade
- [ ] **W2-1 Upgrade major uno alla volta** (firebase, admin, tools, vitest) con CI verde a ogni passo. *Stato 2026-12-23: fatti TypeScript 7, Firebase 13, firebase-tools 16, postcss, actions checkout/setup-node 7 (CI verde su `52726fb`) e Tailwind 4 (PR #29 unita, merge `9e0b5d2`; Dependabot #21 chiusa come superata). Restano firebase-admin e vitest.*
- [ ] **W2-2 Validazione condivisa input, body limit, upload magic-byte.**
- [x] **W2-3 Claim coda notifiche, rate limit atomico, allowlist host push.** *Fatto il 2026-12-24: le consegne passano da `in_coda` a `in_corso` in transazione (due processi non inviano più la stessa consegna; i claim fermi oltre 15 minuti tornano in coda, `src/lib/queue-claim.ts`), i messaggi programmati vengono presi in carico in transazione, il rate limit legge e incrementa in una sola transazione, l'endpoint push deve essere `https` pubblico. Test in `tests/queue-claim.test.ts` e `tests/utils.test.ts`.*
- [ ] **W2-4 Query mirate/paginazione gestione, niente troncamenti silenziosi.** *2026-12-24: nella home il conteggio dei soci attivi e nella dashboard coda notifiche e iscritti mailing usano la query di aggregazione `countDocs` invece di scaricare le schede (fino a 5000 letture per visita). Restano paginazione e query mirate nelle liste della gestione.*
- [ ] **W2-5 Pulizia dead code/asset/docs, etichette Brevo->SendGrid, .env.example allineato.** *Fatto il 2026-12-24: tolto `xlsx` da `serverExternalPackages`, testo privacy del sito su SendGrid, `.env.example` allineato (Telegram, Brevo, cron, GitHub, suffissi anteprima), hint della Messa in esercizio aggiornato. Resta la pulizia di dead code/asset/docs vecchi.*
- [ ] **W2-6 CI gate lint/audit/docker + E2E smoke.**
- [ ] **W2-7 Backup schedulato + restore provato; form pending/conferme/touch target.** *Fatto il 2026-12-24: backup completo ZIP (dati NDJSON, file del bucket, manifest con incluso/escluso) scaricabile da Impostazioni → Backup, ripristino guidato con anteprima e conferma, pianificazione dal cron in `backups/` con gli ultimi 7 archivi e data dell'ultimo backup in Messa in esercizio; provati dal vivo scarico, anteprima, ripristino dati, backup pianificato dal cron e scarico dell'ultimo pianificato (resta consigliata la prova su un progetto separato e la parte su form pending/conferme/touch target).*
- [x] **W2-8 Stato HTTP corretto per le pagine non trovate** (trovata nei test del 2026-12-23): `/news/<slug>` e `/eventi/<slug>` inesistenti rispondono **200** invece di 404, perché il `loading.tsx` globale avvia lo streaming prima che `notFound()` risolva. DoD: slug inesistente → 404 con la pagina di errore; feed e crawler non vedono pagine valide. Rimedi possibili: `dynamicParams = false`/`generateStaticParams` sulle due rotte, oppure togliere il `loading.tsx` dalla radice e metterlo per gruppo di rotte. Rollback: revert. **Nota**: `/news/rss.xml` ora è una rotta statica (`src/app/(sito)/news/rss.xml/route.ts`) e non cade più nel segmento `[slug]`. *Fatto il 2026-12-24: rimosso `src/app/loading.tsx` (lo streaming partiva prima di `notFound()`); lo slug inesistente ora risponde 404 con la pagina di errore.*
- [x] **W2-9 Cache degli asset generati** (trovata nei test del 2026-12-23): `/icon-512.png` costa 4,6 s alla prima richiesta e risponde `max-age=0, must-revalidate`; `/sitemap.xml` idem. DoD: icona `immutable` con hash o `max-age` lungo, sitemap con `max-age` breve (es. 3600). *Fatto il 2026-12-24: `/icon-512.png` con `public, max-age=604800, immutable`; `/sitemap.xml` e `/robots.txt` come rotte esplicite con cache 3600 s e 86400 s; cache di un giorno per favicon, icona Apple e manifest.*

### Wave 3 — P3 innovazione
- [ ] **W3-1 Condividi WhatsApp/Telegram, posti rimanenti, badge notifiche area.**
- [ ] **W3-2 Foglio emergenza stampabile, avviso duplicati, news programmate.** *Fatto il 2026-12-24: foglio di emergenza stampabile degli iscritti confermati in `/gestione/eventi/[id]/emergenza` (pulsante nella scheda evento, una riga per iscritto ordinata per cognome, telefono del tutore per i minorenni, contatto di emergenza, certificato e quota, stile `@media print` in bianco e nero). Restano avviso duplicati e news programmate.*
- [ ] **W3-3 PWA installabile, loghi sponsor ottimizzati.**
- [ ] **W3-4 ICS + uscite RSVP, tessera QR + check-in, QR bonifico SEPA** (dopo go-live reale).

Gate trasversale non in wave: **go-live reale** (login Filippo, upload S3, SendGrid,
cron, dati veri, dominio) resta prerequisito per W3-4 e per chiudere la Fase 0 storica sotto.

**Test in ambiente reale del 2026-12-23** (dettaglio e tabella in `docs/STATUS.md`): pagine pubbliche, rotte di accesso, API protette, header di sicurezza, metadati social e CI sono a posto; le anomalie trovate sono tre — stato 200 invece di 404 sulle pagine di dettaglio inesistenti (W2-8), asset generati senza cache (W2-9) e feed ICS/RSS allora assenti (ora creati: `/eventi.ics` e `/news/rss.xml`). Restano **non verificati** login reale, upload/download, email, cron, push e Telegram: serve una sessione con le credenziali del club.

---

Roadmap operativa per il prossimo agente (o per il club). Fonti di verità: `AGENTS.md` (regole), `docs/STATUS.md` (stato), `docs/DATA_MODEL.md` (schema), `docs/DECISIONS.md` (scelte tecniche). Ogni fase parte solo se la precedente è chiusa; le voci senza codice nuovo sono segnalate.

## Fase M — Chiudere la migrazione a Firebase (priorità attuale)

Il codice è su Firebase e compila (build verde, preview pubblicata). Resta:

1. **[x] Verifica runtime dell'autenticazione** — codice completato (2026-12-19): firma via Identity Toolkit REST server-side + session cookie Admin SDK, registrazione e account operatore via Admin SDK, primo amministratore da `BOOTSTRAP_ADMIN_EMAIL`, verifica email e reset password con token HMAC senza stato inviati via SendGrid, MFA TOTP con codici di recupero su `users/{uid}.mfa`. **La prova con un accesso reale resta da fare con le chiavi del club** (login, email ricevute, enrollment TOTP, accesso con MFA).
2. **Chiavi del club**: `NEXT_PUBLIC_FIREBASE_*` + `FIREBASE_ADMIN_*` (Admin SDK), `APP_URL`, `BOOTSTRAP_ADMIN_EMAIL`, `SENDGRID_API_KEY`, `TELEGRAM_BOT_TOKEN` (vedi `.env.example`). Fase 0 della pagina Messa in esercizio guida questi passi.
3. **[x] Deploy regole e indici Firestore** — il deploy si fa **dall'app**: Impostazioni → Sistema → «Distribuisci regole e indici» crea il ruleset `cloud.firestore` e gli indici composti mancanti di `firestore.indexes.json` (le voci a campo singolo si saltano: Firestore li crea da solo) con le credenziali Admin (`src/lib/firebase/rules.ts`). Al service account servono **Firebase Rules Admin** e **Cloud Datastore Index Admin**, oppure **Firebase Admin**. Il workflow `.github/workflows/deploy-rules.yml` e `firebase deploy --only firestore:rules,firestore:indexes` sono alternative. Le regole deny-by-default proteggono Firestore; L'archivio file via API S3 è server-side e non usa regole Firebase Storage. **Regole pubblicate il 2026-12-21 dalla Console con la sessione del club**, identiche al file del repository; **i 16 indici composti sono stati creati dalla Console il 2026-12-21** e risultano tutti **Abilitato**.
4. **[x] Cron e promemoria su Cloud Scheduler** — codice completato (2026-12-19): l'app crea e aggiorna da sola il job `pedale-cron` su Cloud Scheduler verso `/api/cron/run` (Impostazioni → Sistema → «Distribuisci / aggiorna cron»), con schedule da `CRON_SCHEDULE` e il segreto in `settings/system`; «Aggiorna stato Function» legge lo stato reale del job. Promemoria riscritti sui campi camelCase di Firestore (prima non sarebbero mai scattati): certificati, tessere, apertura/chiusura campagne, digest compleanni, con deduplica in `reminder_dispatches`. **Da provare sul vivo con le chiavi del club**: creazione del job, «Esegui ciclo ora», arrivo dei promemoria.
5. **[x] Webhook email e Telegram** — codice completato (2026-12-19): SendGrid è il provider principale per l'event webhook (URL sulla rotta condivisa `/api/webhooks/brevo?token=…`, che gestisce anche gli eventi Brevo), «Allineamento servizi» lo crea/aggiorna via API; webhook Telegram e push riscritti sui campi camelCase di Firestore. **Da provare sul vivo**: collegamento Telegram, consegne email reali, statistiche consegne.
6. **[x] Codice archivio file su API S3** — adapter server-side per upload, download e cancellazione, bucket privato, namespace separati `media/` e `documents/`, proxy media same-origin e download privato via `/api/documenti` con controllo proprietario/permesso e audit. Il client disattiva i checksum flessibili che l'SDK AWS aggiunge dal 3.729 e che i provider non implementano. `typecheck`, `test` e `build` verdi in CI; bucket privato `pedale-bellariese-files` nel progetto Supabase `pedale` (`eu-west-1`), protocollo S3 attivo e chiavi configurate in Render (`/api/health` riporta `components.storage: "ok"`). **Verifica runtime**: upload/media e documento privato verificati dalla prova archivio del 2026-12-23 (vedi STATUS); i file Firebase Storage preesistenti non vengono migrati automaticamente.
7. **[x] Handoff e istruzioni per il club** — `HANDOFF.md` riscritto per Firebase (stato, debito camelCase restante, tabella delle azioni del club), `CLAUDE.md` allineato (citava ancora lo schema Appwrite), guida passo-passo del club in `attivazione-firebase.md` e `docs/OPERATIONS.md`.

## Fase 0 — Mettere in esercizio

Guida interattiva: Gestione → **Messa in esercizio** (`/gestione/messa-in-esercizio`), con stato «Pronto / Da controllare / Da fare» e pulsante «Esegui verifica». Le voci qui sotto le completa l'agente con la sessione del club nel browser condiviso (Console Firebase, IAM, pulsanti del gestionale); al club restano solo i segreti che l'agente non vede (valori delle schede chiave) e le decisioni di piano.

1. **Variabili d'ambiente dell'hosting**: `NEXT_PUBLIC_FIREBASE_*` (client, escluso il vecchio storageBucket), `FIREBASE_ADMIN_PROJECT_ID` / `FIREBASE_ADMIN_CLIENT_EMAIL` / `FIREBASE_ADMIN_PRIVATE_KEY` (server; si può incollare l'intero JSON nella scheda privata), `S3_ENDPOINT` / `S3_REGION` / `S3_BUCKET` / `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` (archivio file), `APP_URL` e `BOOTSTRAP_ADMIN_EMAIL`; poi `SENDGRID_API_KEY` e `TELEGRAM_BOT_TOKEN` quando il club attiva email e Telegram. Vedi `.env.example`.
2. **Primo avvio**: verificare il bootstrap (pagina Messa in esercizio o Impostazioni → Sistema); registrarsi su `/registrati` con l'email di bootstrap: il ruolo Amministratore si assegna già alla registrazione (una volta sola) e l'accesso è automatico, senza aspettare l'email di verifica.
3. **Operatori e canali**: ruoli e MFA TOTP da Gestione → Sicurezza MFA; webhook Telegram e URL webhook Brevo in Brevo.
4. **Dati reali**: import soci, certificati e documenti; verifica dei certificati in attesa; tesseramenti e quote correnti.
5. **Backup**: in Gestione → Impostazioni → Backup scarica il backup completo (ZIP con dati NDJSON, file del bucket e manifest di ciò che è incluso/escluso), pianificalo con il cron (gli archivi restano in `backups/`, ultimi 7) o ripristina da ZIP con la procedura guidata; conserva una copia fuori dal provider e prova il ripristino su un progetto di prova (vedi `docs/OPERATIONS.md`).
6. **[x] Dominio pubblico** — *aggiornato 2026-12-23*: il sito è online su **https://pedale-bellariese.onrender.com** (Render Free, `render.yaml`, `APP_URL` impostata in Render, dominio aggiunto ai Domini autorizzati Firebase). Resta da fare solo il **dominio proprietario**, se il club lo vuole: acquisto del dominio, DNS verso Render e aggiunta dello stesso ai Domini autorizzati. La preview FreeMilk non è più usata.

## Fase 1 — Consolidamento e affidabilità (codice)

- [x] **Transazioni per capienze e limiti** (fatto con verifica post-scrittura; vedi STATUS per il limite residuo): usare le transazioni di Firestore (o un contatore con retry + vincolo unico) su `event_registration` (`registerEventAction`) e `clothing_order` (`submitOrderAction`) per evitare sovraprenotazioni su volumi alti.
- [x] **Rate limiting distribuito**: sostituire la mappa in memoria (`src/lib/rate-limit.ts`) con uno store condiviso (tabella `rate_limits` sul DB, finestre a chiave `key+bucket`) mantenendo la stessa API.
- [x] **Test end-to-end**: CI su GitHub Actions con `npm ci`, `typecheck`, `test`, `build` a ogni push (`.github/workflows/ci.yml`); i test Playwright su preview restano da aggiungere.
- [x] **Test di import**: unità sul parser CSV/XLSX (mapping intestazioni, errori, avvisi, `missingFiles`) in `src/lib/import.ts`.
- [x] **Hardening HTTP**: header di base in `next.config.ts`; Content-Security-Policy con nonce per request in `src/proxy.ts` (`CSP_MODE=report-only` di default, `enforce` per bloccare) e collector `/api/csp-report`. Provata in locale su home e pagine dinamiche; da portare a `enforce` dopo la verifica in preview.
- [x] **Recupero account MFA**
- [x] **Gestione segreti di sistema**: card «Segreti di sistema» in Impostazioni con rigenerazione di `cron_secret` (che ridistribuisce la Function), webhook Telegram e webhook Brevo (URL aggiornato via API), conferma digitata `RIGENERA`, data di rotazione e audit; VAPID in sola lettura. Il segreto di firma delle disiscrizioni è separato (`unsubscribe_secret`) e i link già inviati restano validi.
- [x] **Allineamento servizi**: card «Allineamento servizi» in Impostazioni con stato per Firebase, job cron/Cloud Scheduler, webhook Telegram, webhook email e chiavi VAPID (verifica live da dati reali), azione «Allinea tutti i servizi» che genera i segreti mancanti, riallinea il cron, reimposta `setWebhook` e crea/aggiorna il webhook Brevo via API v3; logica pura testata (`src/lib/services-check.ts`, `src/lib/webhook-sync.ts`). Da verificare con le chiavi reali in preview.
- [x] **Stack gratuito e portabilità**: configurazione da variabili d'ambiente (`src/lib/deploy-config.ts`), bucket privato S3 (Supabase Storage) con namespace `media/` e `documents/`, cron configurabile con default orario, `Dockerfile` multi-stage `standalone` non-root con healthcheck, export completo del database in NDJSON (`/api/export/completo`) e backup ZIP completo dell'app. Da verificare il passaggio reale a un altro progetto Firebase/S3 con le chiavi del club.

## Fase 2 — Lavoro d'ufficio in meno (report e documenti)

- [ ] **Export CSV/XLSX da UI** per soci, tesseramenti, pagamenti, ordini e iscrizioni (da dashboard e scheda socio), con filtri correnti; riga per fornitore dei capi ordinati (nome, taglia, quantità, prezzo) pronta da girare al fornitore. *Fatto il 2026-12-23: pulsanti CSV/XLSX nelle liste del gestionale di soci, tesseramenti e quote, ordini di vestiario e iscrizioni agli eventi (filtri e ordinamento correnti, righe per capo per il fornitore; `src/lib/exports.ts`, `/api/export/[lista]`). Fatto il 2026-12-24: elenco pagamenti nella nuova pagina `/gestione/pagamenti` con filtri e export CSV/XLSX, e scheda socio in CSV/XLSX con anagrafica, certificati, tesseramenti, quote e ordini (`/api/export/socio?formato=csv|xlsx`). Resta la dashboard.*
- [x] **PDF e stampe**: tessera soci con QR (collegamento all'area soci), lettera di benvenuto, lista iscritti evento con pettorali, scontrino/ricevuta di pagamento (numeri da `payments.receipt_no`). *Fatto il 2026-12-24: tessera socio stampabile con QR in `/area/tessera` (dati con la funzione pura `src/lib/membership-card.ts`, stile e `@media print` in `src/app/globals.css`, link dalla Panoramica e voce «Tessera» tra i tab). Fatto il 2026-12-24: ricevuta di pagamento stampabile in `/gestione/pagamenti/[id]/ricevuta` (funzione pura `src/lib/payment-receipt.ts`, test in `tests/payment-receipt.test.ts`, pulsante «Ricevuta» nell'elenco pagamenti e nella scheda socio, stile `@media print` A4 verticale). Fatto il 2026-12-25: lista iscritti con i pettorali in `/gestione/eventi/[id]/iscritti` (funzione pura `src/lib/registrants-list.ts`, test in `tests/registrants-list.test.ts`, pulsante «Lista iscritti» nella scheda evento, foglio A4 verticale con N., Pettorale, Socio, Email, Quota e Firma, `@media print` dedicato). Fatto il 2026-12-25: lettera di benvenuto stampabile in `/gestione/soci/[id]/lettera` (funzione pura `src/lib/welcome-letter.ts`, test in `tests/welcome-letter.test.ts`, pulsante «Lettera di benvenuto» nella scheda socio, foglio A4 verticale con dati del socio, istruzioni per scheda e certificato medico, coordinate di pagamento se compilate, firma del club e `@media print` dedicato).*
- [ ] **Check-in eventi**: QR per soci (collegamento a `/area`), pagina operatore con ricerca e conferma presenza (nuovo campo `checked_in_at` su `event_registrations`). *Fatto il 2026-12-23 (campi camelCase `checkedInAt` e `addedManually`): QR personale firmato in `/area`, pagina `/gestione/check-in` con ricerca, contatore presenti/attesi, pulsante Presente e avvisi; `src/lib/checkin.ts`, `src/lib/qr.ts`. Fatto il 2026-12-25: export delle presenze dell'evento in CSV/XLSX dalla scheda evento e dalla pagina Check-in (colonne Socio, Email, Stato iscrizione, Ora check-in, Aggiunto a mano; `buildAttendanceExport` in `src/lib/exports.ts`, test in `tests/exports.test.ts`). Da provare dal vivo dopo il deploy.*
- [x] **Campi personalizzati evento**: usare la colonna predisposta events.custom_fields (JSON schema) con rendering automatico nel form iscrizione e nelle risposte. *Fatto il 2026-12-24 (campo `events.customFields`): editor nella scheda evento con etichetta, tipo (testo breve, testo lungo, sì/no, scelta singola con opzioni), obbligatorietà e ordine; il form iscrizione dell'area soci mostra i campi, le risposte sono salvate in `event_registrations.answers`, compaiono nell'elenco iscritti e nell'export iscrizioni (colonne dinamiche). Funzioni pure in `src/lib/event-custom-fields.ts`, test in `tests/event-custom-fields.test.ts`.*
- [x] **Calendario**: feed ICS pubblico per eventi (`/eventi.ics`), import ICS per eventi ricorrenti. *Fatto il 2026-12-23: feed ICS pubblico `/eventi.ics` (eventi pubblicati, fuso Europe/Rome, eventi di più giorni a giornata intera, luogo, descrizione con link alla scheda; `src/lib/feeds.ts`, `src/app/(sito)/eventi.ics/route.ts`). Fatto il 2026-12-24: modulo «Importa eventi da file ICS» in `/gestione/eventi` con parser puro in `src/lib/ics-import.ts` (RRULE giornaliera o settimanale con intervallo, data di fine o numero di volte, occorrenze dei prossimi 12 mesi come bozze, duplicati per titolo e inizio segnalati), test in `tests/ics-import.test.ts`.*
- [x] **RSS/news**: feed RSS delle news (`/news/rss.xml`), sitemap.xml e robots.txt, meta OG per eventi/news. *Fatto il 2026-12-23: `/news/rss.xml` (RSS 2.0 pubblico, cache breve) in `src/app/(sito)/news/rss.xml/route.ts`; sitemap e robots con URL assoluti da `APP_URL` e meta OG già presenti.*
- [x] **Vestiario: consegne**: stato «pronto per ritiro»/«consegnato» con data e firma, riepilogo ritiri per socio; magazzino (giacenze per variante, decremento alla consegna). *Fatto il 2026-12-23: fasi ordinato → pronto per il ritiro → consegnato (con `deliveredAt`/`pickedUpBy` sull'ordine e `deliveredQty` sulle righe), pagina `/gestione/vestiario/ritiri/[memberId]`, giacenze `stockQty` per variante scalate alla consegna entro i capi ordinati; `src/lib/clothing.ts`, `src/app/gestione/vestiario/ritiri/[memberId]/page.tsx`, `deliverOrderAction`. Da provare dal vivo con la sessione staff.*

## Fase 3 — Comunicazioni avanzate

- [ ] **Immagini e allegati** nelle comunicazioni (namespace `media/` già presente); Markdown con immagini embed. *Fatto il 2026-12-23: immagini caricate dal composer nel namespace `media/` con ridimensionamento nel browser, Markdown `![alt](url)`, anteprima email con immagini incorporate e link assoluti, eliminazione delle immagini orfane (`src/lib/communication-images.ts`, `src/app/gestione/comunicazioni/anteprima/route.ts`, `src/components/client/CommunicationImages.tsx`). Resta l'eventuale allegato non immagine.*
- [x] **Statistica apertura/click** via webhook Brevo (`delivered`, `opened`, `click`) sulla coda `message_deliveries` (fatturato `open_count`, `click_count`). *Fatto il 2026-12-24 (campi camelCase `openedAt`/`clickedAt`, contatori `openCount`/`clickCount`, eventi SendGrid `open`/`click` attivati nel webhook): il webhook email registra aperture e click sulla consegna (correlata con `custom_args.deliveryId` o l'ultima email inviata all'indirizzo), `messages.stats` aggrega `emailSent`/`opened`/`clicked` con `openRate`/`clickRate` e la tabella Comunicazioni inviate mostra le percentuali; funzioni pure in `src/lib/communication-metrics.ts`, test in `tests/communication-metrics.test.ts`.*
- [x] **Segmenti salvati**: named audience (tag, evento, filtri certificati/quota) riusabili dal composer. *Fatto il 2026-12-24: collezione `audience_segments`, funzioni pure in `src/lib/audience-segments.ts` (`buildAudienceSegment`, `applyAudienceSegment`, `segmentToAudience`) con test in `tests/audience-segments.test.ts`, azioni `saveAudienceSegmentAction`/`deleteAudienceSegmentAction` (permesso `communications.send`) e componente del composer con salva, Applica ed Elimina.*
- [ ] **Digest configurabile** (giornaliero/settimanale) di scadenze e novità per lo staff, già predisposto dai promemoria.
- [ ] **WhatsApp/SMS** (opzionale): canale di soccorso per certificati urgenti, con API esterna e consenso esplicito; valutare solo se il club lo chiede.

## Fase 4 — Pagamenti online e contabilità (decidere con il club)

- [ ] PSP online (Stripe o SumUp) per quote, iscrizioni eventi e ordini: allo stato attivo i pagamenti sono solo manuali; serve una decisione del club prima di implementare (webhook PSP → `payments`, ricevute PDF, rimborsi).
- [ ] Esport contabile (prima nota, formato per il commercialista) e chiusura di stagione.

## Fase 5 — Accoglienza e comunità

- [ ] **Invito da link**: link firmato per iscrizioni da parte della segreteria con token monouso.
- [ ] **Famiglia e tutori**: più tutei per minorenne, quote familiari, riepilogo per nucleo.
- [ ] **i18n EN** (interfaccia attualmente solo in italiano): scaffolding delle stringhe del sito pubblico, gestionale resta IT.
- [ ] **Miglioramenti UX**: aspetto/osservazioni da smoke test reali, dark mode del sito pubblico, dettagli tipografici, empty state e microcopy.

## Piano di consolidamento (2026-12-26)

Priorità decrescente; ogni voce si chiude solo con test e verifica registrati in
`docs/STATUS.md`. Il collaudo operativo completo è in `docs/QA-PLAN.md`.

| Priorità | Obiettivo | Criterio di accettazione verificabile | Stato |
| --- | --- | --- | --- |
| P0 | Permessi personalizzati fail-closed | configurazione assente → default; configurazione valida vuota → revoca; errore/risposta invalida → nessun permesso; test unitari in `tests/role-permissions.test.ts` | codice e test unitari; verifica su ambiente reale in QA |
| P0 | Pagamento del dovuto residuo atomico | residuo calcolato server-side, rifiuto di importi non validi/oltre il residuo/saldo completo, transazione unica pagamento+posizione+ricevuta, idempotenza; test in `tests/payment-ledger.test.ts` | codice e test unitari; prova transazionale su QA/emulatore aperta |
| P0 | Unicità numerazione ricevute | registro persistente `receipt_numbers` scritto in transazione, retry su collisione, rifiuto duplicati; test in `tests/receipt-numbering.test.ts` | codice e test unitari; prova concorrente su QA aperta |
| P1 | Architettura e stato allineati | `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, STATUS e ROADMAP descrivono i servizi reali e separano codice da verifiche manuali | fatto in questo piano; controllo di coerenza periodico |
| P1 | Procedure operative ripetibili | `docs/OPERATIONS.md` contiene locale/QA, ruoli, pagamento/ricevuta, notifiche, backup, errori/audit con collegamento a codice o test | fatto; le procedure non verificabili sono marcate aperte |
| P1 | Collaudo QA isolato | piano in `docs/QA-PLAN.md` con ambiente, prerequisiti, passi, risultati attesi/osservati ed evidenze per iscrizione/firma, email, pagamenti, ricevute, export/730, backup/ripristino | piano preparato; esecuzione **da fare** con credenziali/ambiente QA |
| P2 | Report finale e proposta PR | tabella priorità/rilievo/stato/file/test/esito/rischio residuo e PR senza merge/deploy | preparato in questa consegna |

## Come procedere (per l'agente)

1. Leggere `AGENTS.md` prima di ogni modifica; `docs/STATUS.md` è la checklist da aggiornare a ogni consegna.
2. Ogni voce qui sopra vale una frase di consegna; le voci con `[ ]` sono senza codice già scritto. Nuovi campi/permessi seguono le regole in `AGENTS.md` (schema canonico, matrice permessi, audit).
3. Prima di tutto: chiudere la Fase 0 — l'agente può farla quasi tutta con la sessione del club nel browser condiviso (Console Firebase, IAM, pulsanti del gestionale); al club restano solo i valori delle schede chiave e le decisioni di piano.
4. Preferire modifiche incrementali e verificabili: build (publish preview) a ogni step, test unità dove c'è logica pura, E2E quando la Fase 1 li ha resi disponibili.
