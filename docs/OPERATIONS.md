# Operazioni

## Hosting attuale (2026-12-27)

Il sito gira come servizio web Docker definito in `render.yaml` (Render, piano Free, `branch: main`, healthcheck `/api/health`); l'URL pubblico è in `APP_URL`. Le variabili d'ambiente si impostano nella dashboard del servizio (`sync: false`: mai nel repository): `APP_URL`, `FIREBASE_ADMIN_PRIVATE_KEY` (anche l'intero JSON), `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `SENDGRID_API_KEY` (oppure `BREVO_API_KEY` o `RESEND_API_KEY`, alternative), `STRIPE_SECRET_KEY`/`STRIPE_WEBHOOK_SECRET` (facoltative). `SUPABASE_SECRET_KEY` è facoltativa e serve solo a `/api/supabase/check` per elencare le tabelle dello scaffold Supabase; `BOOTSTRAP_ADMIN_EMAIL` serve alla prima registrazione dell'amministratore. I valori pubblici (config web Firebase, endpoint/regione/bucket S3, URL e chiave pubblicabile Supabase) sono default in `src/lib/project-defaults.ts`. Il piano Free spegne il servizio con l'inattività: la prima visita può richiedere ~50 s. Architettura completa e verifica manuale aperta: `docs/ARCHITECTURE.md` e `docs/STATUS.md`.

## Checklist di messa online

Guida interattiva: Gestione → **Messa in esercizio** (`/gestione/messa-in-esercizio`). Mostra ogni controllo della Fase 0 con stato «Pronto», «Da controllare» o «Da fare»; con «Esegui verifica» legge Firestore, l'accessibilità del bucket dell'archivio file, gli amministratori, i soci, le regole Firestore, Cloud Scheduler e Telegram senza modificare dati. La reachability non verifica la visibilità pubblica del bucket: quella va controllata nel pannello del provider.

1. **Progetto Firebase** (regione UE): progetto creato; **Authentication** (email/password) e **Firestore** attivati; dominio del sito aggiunto in Authentication → Authorized domains. Firebase Storage non è usato.
2. **Regole e indici Firestore**: si distribuiscono **dall'app**: Impostazioni → Sistema → «Distribuisci regole e indici». Invia `firestore.rules` e gli indici mancanti di `firestore.indexes.json` con le credenziali Admin, quindi bastano le chiavi Firebase del punto 4 (nessun segreto su GitHub). Al service account servono i ruoli **Firebase Rules Admin** (`roles/firebaserules.admin`) e **Cloud Datastore Index Admin** (`roles/datastore.indexAdmin`), oppure il più ampio **Firebase Admin**. Alternative: workflow manuale «Deploy regole Firebase» su GitHub o `firebase deploy --only firestore:rules,firestore:indexes`. Le regole negano ogni accesso diretto dal client; l'archivio via API S3 è server-side e Firebase Storage non si usa né si distribuiscono sue regole.
3. **Chiavi di servizio**: Firebase Console → Impostazioni progetto → Account di servizio → «Genera nuova chiave privata»; le tre voci del JSON vanno nelle variabili d'ambiente `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY`. In alternativa, si può incollare **l'intero JSON** nella scheda `FIREBASE_ADMIN_PRIVATE_KEY`: l'app ne ricava da sola `client_email`, `private_key` e project ID (`adminCredentials()` in `src/lib/firebase/admin.ts`). Se la chiave viene scaricata nel browser dell'app e il file non si trova, generarla da Safari o da Cloud Shell. Le chiavi web (`NEXT_PUBLIC_FIREBASE_*`) vengono da Impostazioni progetto → Generali.
4. **Variabili d'ambiente dell'hosting** (vedi `.env.example`): `APP_URL`, `FIREBASE_ADMIN_PRIVATE_KEY`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `SENDGRID_API_KEY` (o `BREVO_API_KEY` o `RESEND_API_KEY`), `BOOTSTRAP_ADMIN_EMAIL` e `TELEGRAM_BOT_TOKEN` (facoltativo). I valori pubblici (Firebase web, endpoint/regione/bucket S3, progetto e service account Firebase) sono già predefiniti in `src/lib/project-defaults.ts` e si sovrascrivono solo se serve. I valori dell'archivio si inseriscono solo nelle schede dell'hosting, mai in chat o nel repository.
5. **Primo avvio**: all'avvio l'app scrive in `settings/system` i segreti interni (cron, webhook Telegram, webhook email, token email, chiavi VAPID). Controllare in Gestione → Impostazioni → Sistema che i segreti risultino generati.
6. **Primo admin**: registrarsi su `/registrati` con l'email di `BOOTSTRAP_ADMIN_EMAIL`: il ruolo Amministratore viene assegnato una sola volta **già alla registrazione** e l'accesso è automatico (si finisce direttamente in `/gestione`). L'email di verifica non è più necessaria: senza un provider email configurato il link non arriverebbe. Se si preferisce, l'email si verifica più tardi da Gestione → Sicurezza MFA.
7. **Email**: impostare il mittente in Impostazioni → Email (e il dominio verificato nel provider); inserire `SENDGRID_API_KEY`, `BREVO_API_KEY` oppure `RESEND_API_KEY` (alternative) nelle variabili d'ambiente dell'hosting. Con Resend senza dominio verificato il mittente predefinito è `onboarding@resend.dev`, che consegna solo all'indirizzo dell'account. Inviare un test da Comunicazioni.
8. **Telegram**: impostare il canale, premere «Attiva / verifica webhook Telegram», controllare che il bot sia amministratore del canale.
9. **Cron**: il workflow GitHub Actions `.github/workflows/cron.yml` chiama `POST {APP_URL}/api/cron/run` con `x-cron-secret` ogni ora al minuto 17; in alternativa configura Cloud Scheduler verso lo stesso endpoint con `CRON_SECRET` (vedi sezione Cron); nel frattempo usare «Esegui ciclo ora» in Impostazioni → Sistema.
10. **Contenuti**: completare pagine e impostazioni sito; pubblicare le prime news/eventi.
11. **Import**: caricare il template, compilare, analizzare, correggere, importare. Verificare i certificati in attesa e approvarli.
12. **Backup**: scaricare il backup completo da Impostazioni → Backup (ZIP con dati NDJSON, file del bucket e manifest), pianificarlo con il cron (gli archivi restano in `backups/`, ultimi 7) o ripristinare da ZIP; `/api/export/completo` resta disponibile per il solo NDJSON.

## Procedure operative passo-passo

Queste procedure valgono per il lavoro quotidiano e per gli ambienti di prova. Ogni passo richiama il file, la configurazione o il test che lo implementa; ciò che richiede un ambiente reale e non è stato eseguito è indicato come **attività aperta** e rimanda a `docs/STATUS.md` §4. Non inserire segreti, chiavi o URL privati in questo documento.

### 1. Configurazione locale e ambienti di test

**Sviluppo locale**

1. Installare Node 22 e npm (la CI usa Node 22 in `.github/workflows/ci.yml`), poi eseguire `npm ci` e avviare l'app con `npm run dev` (`package.json`).
2. Creare `.env.local` copiando `.env.example`: `.gitignore` ignora `.env` e `.env*.local`, mentre `.dockerignore` esclude `.env.*` (tranne `.env.example`) dall'immagine. Il file resta solo sulla macchina di sviluppo e non va committato.
3. Senza credenziali il sito pubblico usa i valori predefiniti di `src/lib/project-defaults.ts` e i contenuti di riserva di `src/lib/content.ts`. Area soci e gestione richiedono invece credenziali Firebase Admin valide: `FIREBASE_ADMIN_PRIVATE_KEY` (anche l'intero JSON del service account, ricostruito da `adminCredentials()` in `src/lib/firebase/admin.ts`) e la configurazione web `NEXT_PUBLIC_FIREBASE_*` letta da `src/lib/firebase/client.ts`.
4. Per lavorare in locale su dati finti usare un progetto Firebase di prova separato: attivare Authentication (email/password) e Firestore, generare la chiave del service account, aggiungere l'host locale ai domini autorizzati (Checklist di messa online, punto 1) e impostare in `.env.local` `FIREBASE_ADMIN_*` (oppure il solo JSON in `FIREBASE_ADMIN_PRIVATE_KEY`), `NEXT_PUBLIC_FIREBASE_*`, `BOOTSTRAP_ADMIN_EMAIL` con un'email di prova e `APP_URL` con l'indirizzo locale. Per i file usare un bucket S3 di prova privato (`S3_*`); per email, Telegram e Stripe usare chiavi di test o lasciarle vuote: i canali restano non configurati e lo mostrano in Comunicazioni e Impostazioni.
5. Al primo avvio con credenziali Admin valide `ensureFirebaseReady()` (`src/lib/firebase/bootstrap.ts`, chiamata da `src/instrumentation.ts` e da `/api/cron/run`) genera in `settings/system` i segreti mancanti (cron, unsubscribe, checkin, email, Telegram, webhook email, VAPID) e i ruoli predefiniti se assenti. La registrazione con l'email di `BOOTSTRAP_ADMIN_EMAIL` assegna il primo ruolo Amministratore una sola volta (vedi §2).
6. Distribuire regole e indici sul progetto di prova da Gestione → Impostazioni → Sistema → «Distribuisci regole e indici» oppure con `npm run firebase:deploy:rules` (dopo `npm run firebase:login`; `firebase-tools` è in devDependencies).
7. Eseguire i controlli automatici: `npm run typecheck`, `npm run test` (Vitest: test unitari che in CI girano senza credenziali né servizi esterni) e `npm run build`, gli stessi comandi della CI `.github/workflows/ci.yml`. Il `Dockerfile` costruisce l'immagine `standalone`; la CI non costruisce l'immagine Docker (attività del backlog in `docs/ROADMAP.md` §2).

**Ambiente di test/QA isolato**

1. Ripetere i passi 1–6 con un progetto Firebase e un bucket S3 dedicati al QA, credenziali diverse da produzione e un `BOOTSTRAP_ADMIN_EMAIL` di prova. Impostare sempre `APP_URL` all'indirizzo pubblico dell'ambiente: in produzione, senza `APP_URL`, `getBaseUrl()` (`src/lib/utils.ts`) ripiega su un indirizzo pubblico fisso e non usa l'header `Host` (per non rendere avvelenabili i link con token), quindi cron, link nelle email e webhook finirebbero altrove.
2. Aggiungere l'host di prova fra i domini autorizzati Firebase (Checklist di messa online, punto 1) e verificare lo stato in Gestione → Messa in esercizio (`src/lib/setup-check.ts`, `src/lib/setup.ts`).
3. Usare solo dati sintetici (soci, certificati, eventi, ordini di prova), chiavi email e Stripe di test e nessun destinatario o pagamento reale. Per i webhook serve un endpoint HTTPS pubblico raggiungibile dal provider (Stripe e il provider email non possono chiamare un indirizzo locale).
4. Per ogni prova annotare ambiente e versione, prerequisiti, passaggi, risultato atteso e osservato, evidenza non sensibile, esito e problemi residui, come richiesto dai criteri QA di `docs/STATUS.md` §4 e dal piano/registro in `docs/QA.md`.

**Emulatori Firebase**: `firebase.json` dichiara gli emulatori Auth (porta 9099) e Firestore (porta 8080) e `package.json` espone `npm run firebase:emulators`, ma il codice dell'app non chiama `connectAuthEmulator`/`connectFirestoreEmulator` né imposta variabili d'ambiente per gli emulatori. L'uso degli emulatori con l'app non è quindi verificato: finché non viene collegato, per lo sviluppo locale usare un progetto Firebase di prova.

**Riferimenti**: `package.json`, `.env.example`, `.gitignore`, `.dockerignore`, `firebase.json`, `.github/workflows/ci.yml`, `Dockerfile`, `src/lib/project-defaults.ts`, `src/lib/firebase/admin.ts`, `src/lib/firebase/client.ts`, `src/lib/firebase/bootstrap.ts`, `src/lib/content.ts`, `src/lib/utils.ts` (`getBaseUrl`), `src/lib/setup-check.ts`, test `tests/admin-credentials.test.ts`, `tests/deploy-config.test.ts`, `tests/setup-check.test.ts`.

**Attività aperte**: collegamento dell'app agli emulatori Firebase e relativa prova; ambiente QA dedicato e prove live di email, pagamenti e backup/ripristino (`docs/STATUS.md` §4); build Docker e smoke E2E in CI (`docs/ROADMAP.md` §2).

### 2. Gestione ruoli e permessi

**Primo amministratore**

1. Impostare `BOOTSTRAP_ADMIN_EMAIL` nelle variabili d'ambiente dell'hosting prima della prima registrazione.
2. Registrarsi su `/registrati` con quella email: `registerWithPassword()` (`src/lib/firebase/auth.ts`) crea l'account, `maybeAssignBootstrapAdmin()` assegna il ruolo `admin` in `user_roles/{uid}` solo se non esiste già alcun amministratore, e la registrazione fa anche l'accesso automatico (`registerAction` in `src/app/actions.ts`). Non serve l'email verificata.
3. Se esiste già un amministratore, la registrazione con la stessa email di bootstrap non riassegna il ruolo. Da quel momento gli altri operatori si creano dalla pagina Utenti e ruoli.

**Operatori, ruoli e permessi**

1. Aprire Gestione → **Utenti e ruoli** (`/gestione/utenti`, permesso `users.manage`; la pagina usa `requireStaffPage("users.manage")`).
2. **Invita operatore**: inserire nome, email, ruolo e scadenza (data odierna o futura, predefinita a 7 giorni) e premere «Genera invito». `inviteOperatorAction` verifica il permesso, crea la riga in `operator_invites` con stato `in_attesa`, firma il token del link `/invito/<token>` con HMAC-SHA256 (`src/lib/operator-invites.ts`) e accoda l'email nella coda notifiche. L'operatore apre il link, imposta password e conferma (almeno 8 caratteri): `acceptOperatorInviteAction` verifica il token, consuma l'invito in transazione (`status: "usato"`), crea o aggiorna l'account Firebase Auth, assegna il ruolo in `user_roles` e i custom claims, registra l'audit `utente.operatore` e lo riporta al login. Token scaduto, già usato o manomesso mostrano un messaggio chiaro con invito a chiederne uno nuovo. Se l'email non parte subito, la consegna resta in coda al ciclo successivo. Sotto il modulo l'elenco degli inviti mostra nome, email, ruolo, scadenza e stato (in attesa, usato, scaduto, annullato) dal più recente: per quelli in attesa «Revoca» imposta `status: "annullato"` e invalida il link (`utente.invito-revocato`), mentre «Nuovo invito» annulla il precedente e crea un nuovo invito con nuovo token e nuova email in coda (`utente.invito-rigenerato`).
3. **Nuovo ruolo personalizzato**: aprire «Nuovo ruolo personalizzato», inserire nome (e descrizione) e premere «Crea ruolo». Il ruolo nasce senza permessi: aprirlo nella sezione «Ruoli e permessi», spuntare i permessi e premere «Salva permessi». I permessi disponibili sono definiti in `src/lib/permissions.ts` (chiavi come `members.read`, `payments.manage`, `users.manage`, `audit.read`). Senza `admin.access` un ruolo non entra in `/gestione`.
4. **Ruolo Amministratore**: nella pagina i permessi sono forzati a tutti (`saveRolePermissionsAction` salva tutte le chiavi di `ALL_PERMISSION_KEYS`); `admin` ha sempre tutti i permessi e `isStaff` lo riconosce come staff.
5. **Rimuovere un ruolo**: nella scheda «Operatori e accessi» premere l'icona cestino sulla riga dell'operatore. `removeUserRoleAction` elimina solo la riga `user_roles`: l'account Firebase e l'eventuale scheda socio restano. L'ultimo amministratore non può essere rimosso (errore «Non puoi rimuovere l'ultimo amministratore.»).
6. Le modifiche a ruoli e permessi valgono dalla richiesta successiva: `getSessionUser()` legge `user_roles` e `role_permissions` a ogni richiesta e `requirePermission`/`requireStaffPage`/`hasPermission` controllano i permessi lato server in pagine, Server Action e API. I custom claims vengono scritti alla creazione (`setCustomClaims`) ma non sono la fonte dei controlli dell'app.
7. **Comportamento fail-closed**: le letture di ruoli e permessi hanno un timeout di 5 secondi (`PERMISSIONS_READ_TIMEOUT_MS` in `src/lib/firebase/auth.ts`). Se la lettura fallisce o la risposta è malformata, l'utente non ottiene permessi e viene mostrato l'errore «Permessi non verificabili» (`resolveRolePermissions` in `src/lib/role-permissions.ts`; in gestione il layout reindirizza a `/gestione?errore=permessi-non-verificabili`). Una configurazione valida ma vuota revoca i permessi; i preset `ROLE_PRESETS` valgono solo se la configurazione non esiste e il bootstrap è previsto (`BOOTSTRAP_ADMIN_EMAIL` impostata).

**Verifica**: creare un ruolo di prova con solo `admin.access` e verificare che l'operatore entri in `/gestione` ma non nelle pagine senza permesso; togliere `admin.access` e verificare il redirect a `/gestione?errore=accesso-negato`; controllare le voci `utente.invito`, `utente.operatore`, `ruolo.crea`, `ruolo.permessi` e `utente.ruolo-rimosso` nel Registro attività.

**Riferimenti**: `src/lib/permissions.ts`, `src/lib/role-permissions.ts`, `src/lib/operator-invites.ts`, `src/lib/firebase/auth.ts`, `src/lib/auth.ts`, `src/lib/firebase/bootstrap.ts`, `src/app/gestione/utenti/page.tsx`, `src/app/invito/[token]/page.tsx`, `src/app/gestione/layout.tsx`, `src/app/actions.ts` (`inviteOperatorAction`, `revokeOperatorInviteAction`, `renewOperatorInviteAction`, `acceptOperatorInviteAction`, `createRoleAction`, `saveRolePermissionsAction`, `removeUserRoleAction`), test `tests/role-permissions.test.ts`, `tests/operator-invites.test.ts`.

**Ricerca globale**

1. La barra in alto nel gestionale apre `/gestione/cerca?q=…` (permesso `admin.access`): cerca soci, eventi, ordini, pagamenti, spese e fornitori con al massimo 10 risultati per sezione e conteggio totale; le sezioni sono filtrate in base ai permessi dell'operatore.
2. Le sezioni «Spese» (descrizione, fornitore, numero documento) e «Fornitori» (ragione sociale, referente, P.IVA/CF) richiedono il permesso `payments.manage` e i risultati aprono `/gestione/spese?modifica=…` e `/gestione/fornitori?modifica=…`. Funzioni pure in `src/lib/global-search.ts` (`searchExpenses`, `searchSuppliers`, `buildGlobalSearchResults`), test in `tests/global-search.test.ts`.

**Attività aperte**: la rimozione di un ruolo non aggiorna i custom claims (non usati per l'autorizzazione dell'app). Prova live di invito operatore, attivazione con Firebase Auth, reset password e MFA con account reali: `docs/STATUS.md` §4.

### 3. Ciclo pagamento e ricevuta

**Incasso manuale (bonifico, contanti, POS, altro)**

1. Aprire la posizione da incassare:
   - **Quota di tesseramento**: Gestione → Tesseramenti (`/gestione/tesseramenti`) → «Incassa» sulla riga, oppure Gestione → Soci → scheda socio → «Registra pagamento».
   - **Quota divisa in rate**: Gestione → Soci → scheda socio → «Dividi la quota in rate» (2–12 rate e prima scadenza), poi «Registra incasso rata N» per ciascuna rata. Con un piano rate attivo l'incasso libero sulla quota è rifiutato con «Questo tesseramento è diviso in rate: incassa le rate dalla scheda socio.».
   - **Ordine vestiario**: Gestione → Vestiario → «Gestisci» sull'ordine → sezione pagamento (solo se l'ordine non è già pagato/esente e ha un totale).
   - **Quota iscrizione evento**: Gestione → Eventi → scheda evento → iscritto → modulo pagamento (solo con quota evento e iscrizione non saldata).
2. Compilare i campi del modulo: **Importo €** (convertito in centesimi con `parseEuroToCents`), **Metodo**, **Data** (predefinita a oggi in Europe/Rome), **Ricevuta** (lasciare vuoto per far assegnare il numero automatico), **Riferimento** (CRO, note) ed eventuali note. Il modulo include un campo nascosto `payment_request_id` generato con `randomToken(8)` per rendere idempotente l'invio.
3. Premere «Registra incasso» (o «Registra pagamento»). `adminRecordPaymentAction` richiede `payments.manage` e chiama `recordAdminPaymentWithReceiptNumber` (`src/lib/payment-recording.ts`): in un'unica transazione Firestore legge il documento di destinazione e i pagamenti già registrati, calcola il residuo autorevole e valida l'importo inserito. Sono rifiutati importi nulli/negativi o non interi, importi superiori al residuo, posizioni esenti o già saldate e destinazioni senza totale (`evaluateTargetPayment` in `src/lib/payment-balance.ts`).
4. Esito: un incasso parziale imposta `paymentStatus: "parziale"`; il saldo esatto imposta `paymentStatus: "pagato"` (per il tesseramento salva anche data, metodo e numero ricevuta). Nella stessa transazione vengono creati il pagamento in `payments` e aggiornata la destinazione. Un secondo invio con lo stesso `payment_request_id` e la stessa destinazione restituisce il pagamento esistente senza duplicarlo; riutilizzare lo stesso identificativo su un'altra destinazione dà errore.
5. Se l'importo è già stato saldato o supera il residuo, la pagina mostra l'errore (per il superamento del residuo anche con l'importo residuo disponibile); ricaricare la pagina per ottenere un nuovo `payment_request_id` e i valori predefiniti aggiornati.

**Numerazione e stampa della ricevuta**

1. Configurare la numerazione in Gestione → Impostazioni → **Numerazione ricevute** (`settings.manage`): prefisso, numero iniziale (1–999999) e «Azzera la numerazione ogni anno». I valori stanno in `settings/receipts`; il formato predefinito è `PREFISSO-AAAA-0001` con azzeramento annuale, altrimenti `PREFISSO0001` (`src/lib/receipt-numbering.ts`). I pagamenti già registrati non vengono rinumerati.
2. Quando si registra un pagamento senza numero manuale, `assignReceiptNumberInTransaction` assegna il prossimo progressivo dell'anno nella stessa transazione: aggiorna il contatore `settings/receipt_counter`, crea il vincolo univoco in `receipt_claims` e ripete la transazione fino a 5 volte in caso di collisione di scrittura (`src/lib/receipt-uniqueness.ts`). Un numero manuale già usato da un altro pagamento viene rifiutato con «Numero ricevuta … già utilizzato.».
3. Stampare la ricevuta da Gestione → Pagamenti → colonna «Stampa» → «Ricevuta» (`/gestione/pagamenti/[id]/ricevuta`, permesso `payments.manage`, 404 se il pagamento non esiste) oppure, per il socio, da Area soci → Tesseramento → «Ricevuta» (`/area/ricevute/[id]`, accessibile solo se il pagamento appartiene al socio). Il foglio A4 è composto da `buildPaymentReceipt` (`src/lib/payment-receipt.ts`, test `tests/payment-receipt.test.ts`) con la nota «Documento non fiscale».

**Prima nota contabile per il commercialista**

1. Aprire Gestione → Pagamenti → «Prima nota» (`/gestione/pagamenti/prima-nota`, permesso `payments.manage`), raggiungibile anche dal menu «Altro» di Gestione → Tesseramenti per chi ha il permesso pagamenti. La pagina carica i pagamenti, i soci, i tesseramenti, gli ordini con le campagne, le iscrizioni e gli eventi e costruisce la prima nota con `buildPrimaNota` (`src/lib/accounting-export.ts`, servito da `src/lib/prima-nota-server.ts`).
2. Impostare i filtri **Stagione**, **Dal** e **Al** e premere «Filtra»: il periodo è inclusivo sulle date di incasso (`paidOn`), la stagione è ricavata dal tesseramento, dall'ordine/campagna o dall'evento collegato e, se manca, dall'anno della data di incasso; date o stagioni non valide vengono ignorate. «Azzera filtri» riporta tutti i movimenti.
3. Formato di prima nota: una riga per incasso con **Data**, **Stagione**, **Tipo incasso** (Quota tesseramento, Ordine vestiario, Iscrizione evento), **Causale**, **Socio / ordine**, **Conto** (Cassa per contanti, Banca per bonifico/assegno, POS/carta, Stripe, Altro/non indicato), **Importo lordo**, **Importo netto**, **Metodo**, **Numero ricevuta** e **Riferimento Stripe** (id sessione Checkout o riferimento del pagamento Stripe). L'importo lordo è `amountCents`; il netto è `netCents` se presente, altrimenti lordo meno `feeCents` (commissioni) se presenti, altrimenti uguale al lordo.
4. I totali sono mostrati nella pagina (movimenti, lordo, netto, conti movimentati) e nel **riepilogo per conto**; il download CSV e XLSX contiene sia le righe filtrate sia il riepilogo per conto: nel CSV come sezioni «Prima nota» e «Riepilogo per conto», nell'XLSX come due fogli. I link scaricano `/api/export/primanota?formato=csv|xlsx&stagione=…&dal=…&al=…` (stesso elenco export del gestionale, permesso `payments.manage`). La pagina è raggiungibile da Pagamenti → «Prima nota» e dal menu «Altro» di Tesseramenti; i pulsanti CSV/XLSX sono nella pagina della prima nota.
- **Attività aperte**: il formato di prima nota va confermato con il commercialista del club; il download con dati reali non è stato provato in questo ambiente (verifiche su codice e test unitari `tests/accounting-export.test.ts`).

**Spese del club**

1. Aprire Gestione → Pagamenti → «Spese» (`/gestione/spese`, permesso `payments.manage`): il registro conserva data, categoria (quota federale, materiale, eventi, assicurazione, altro), descrizione, fornitore, importo in centesimi, metodo di pagamento e numero documento facoltativo in `expenses`.
2. I filtri per anno, periodo («Dal»/«Al», date `YYYY-MM-DD`), categoria, testo, metodo e fornitore (selettore con i fornitori presenti nelle spese caricate) restano compilati dopo l'invio e aggiornano elenco, totale spese, numero movimenti, categoria maggiore, totali per categoria (e per anno quando è selezionato «Tutti gli anni»), riepilogo per fornitore, link di modifica e pulsanti CSV/XLSX; le stesse regole sono in `src/lib/expenses.ts` (`normalizeExpenseFilters`, `hasExpenseFilters`, `filterExpensesForList`) con test `tests/expenses.test.ts` e `tests/expenses-export.test.ts`.
3. «Nuova spesa» crea il documento con audit `spesa.crea`; «Modifica» carica la spesa nel modulo e salva con `spesa.modifica`; «Elimina» rimuove il documento con `spesa.elimina`. Importi non validi o minori di zero vengono rifiutati e l'esito è mostrato in pagina.
4. La sezione «Budget mensile per categoria» salva per ogni categoria un importo mensile in `settings/expense_budgets` (importi in centesimi, audit `spesa.budget`); la pagina confronta il budget con lo speso del mese corrente a Roma mostrando residuo, percentuale, barra e superamento in rosso. Funzioni pure in `src/lib/expense-budget.ts`, test in `tests/expense-budget.test.ts`.
5. La scheda «Spese per fornitore» raggruppa le spese filtrate per fornitore con numero movimenti, totale e percentuale sul totale, ordinandole dal totale più alto ed escludendo i movimenti senza fornitore (`summarizeExpensesBySupplier` in `src/lib/expenses.ts`, test in `tests/expenses.test.ts`); il nome di ogni fornitore è cliccabile e applica il filtro per fornitore mantenendo gli altri filtri attivi e i link di modifica.
6. Se una spesa registrata o modificata porta lo speso del mese della sua categoria oltre il budget in `settings/expense_budgets`, `saveExpenseAction` chiama `notifyExpenseBudgetOverrun` (`src/lib/expense-budget-alert-server.ts`): accoda via coda notifiche (`queueBulkMessage`, canali `inapp` e `email`, categoria `servizio`) una notifica interna e un'email agli utenti con permesso `payments.manage` (amministratore incluso, lettura permessi fail-closed) con categoria, mese, budget, speso e superamento; deduplica in `reminder_dispatches` (`ruleKey: expense_budget_alert`, `dueKey: AAAA-MM:categoria`) e scrive l'audit `spesa.budget-superato`. Funzioni pure in `src/lib/expense-budget-alert.ts`, test in `tests/expense-budget-alert.test.ts`.
7. Ogni spesa può avere una ricevuta o un documento di spesa (PDF, JPG o PNG, massimo 10 MB) caricato dalla colonna «Ricevuta» della tabella con «Carica» e gestito con «Sostituisci» e «Rimuovi»: il file viene salvato nel namespace privato `documents/` con nome leggibile generato da data e descrizione, i riferimenti restano sulla spesa (`receiptFileId`, `receiptName`, `receiptMime`, `receiptSize`) e il download passa da `/api/documenti?tipo=spesa&id=…` con permesso `payments.manage` e audit `spesa.ricevuta-download`; caricamento, sostituzione e rimozione scrivono l'audit `spesa.ricevuta`, e l'eliminazione della spesa cancella anche il file. Validazione e composizione del nome sono in `src/lib/expense-receipt.ts` con test in `tests/expense-receipt.test.ts`.
8. Il pulsante «Stampa spese» apre `/gestione/spese/stampa` con gli stessi filtri correnti (anno, categoria, fornitore, testo, metodo) e un modulo per modificarli: la pagina compone con `buildExpensePrint` (`src/lib/expense-print.ts`, test `tests/expense-print.test.ts`) un foglio A4 verticale in bianco e nero con intestazione logo e nome del club, titolo «Riepilogo spese – …», totale spese, movimenti, categoria maggiore, totali per categoria, riepilogo per fornitore, tabella delle spese filtrate e nota «Documento gestionale non fiscale»; il pulsante «Stampa spese» e il link di ritorno a Spese sono nascosti in stampa.
9. La sezione «Importa spese» accetta un file CSV o XLSX (massimo 15 MB e 1000 righe) con colonne Data, Categoria, Descrizione, Fornitore, Importo, Metodo e Documento, riconosciute anche con sinonimi (per esempio Causale, Metodo pagamento, Numero documento): l'anteprima valida date, categorie, metodi e importi in euro, mostra righe valide, avvisi, scarti e possibili duplicati (stessa data, importo, descrizione e fornitore già presenti in `expenses`) senza scrivere nulla; «Conferma importazione» crea le spese valide in `expenses` con audit `spesa.importa`. Funzioni pure in `src/lib/expense-import.ts`, test in `tests/expense-import.test.ts`.
- **Attività aperte**: inserimento, modifica, eliminazione, caricamento e download delle ricevute, stampa del riepilogo, importazione spese da CSV/XLSX, avviso di budget con invio reale e resa mobile non sono stati provati dal vivo con Firestore reale in questo ambiente.

**Anagrafica fornitori**

1. Da Gestione → Spese premere «Fornitori» (oppure aprire `/gestione/fornitori`, permesso `payments.manage`) per l'anagrafica in `suppliers`: ragione sociale, referente, email, telefono, P.IVA/CF, IBAN, note e stato attivo.
2. «Nuovo fornitore» crea il documento con audit `fornitore.crea`; «Modifica» carica il fornitore nel modulo e salva con `fornitore.modifica`; «Elimina» rimuove il documento con `fornitore.elimina` senza modificare le spese collegate. La ragione sociale è obbligatoria e univoca senza distinzione maiuscole/minuscole; l'email è facoltativa ma deve essere valida.
3. L'elenco mostra per ogni fornitore referente, contatti, P.IVA/CF, stato attivo, totale speso e collegamento alle spese filtrate (`/gestione/spese?anno=&fornitore=…`, tutti gli anni); il modulo di filtro cerca per testo su ragione sociale, referente, email e P.IVA/CF, filtra per stato (tutti, attivi, non attivi), mostra il conteggio dei risultati e ha «Azzera filtri»; i filtri restano compilati dopo l'invio e lo stato vuoto è «Nessun fornitore registrato» (o «Nessun fornitore corrisponde ai filtri.» con filtri attivi). Funzioni pure in `src/lib/suppliers.ts` (`normalizeSupplierFilters`, `hasSupplierFilters`, `filterSuppliersForList`), test in `tests/suppliers.test.ts`.
4. In Gestione → Spese il filtro fornitore propone anche i fornitori dell'anagrafica e il campo fornitore della nuova spesa suggerisce i fornitori attivi, lasciando comunque inserire un nome libero per fornitori non registrati.
5. La sezione «Importa fornitori» accetta un file CSV o XLSX (massimo 15 MB e 1000 righe) con colonne Ragione sociale, Referente, Email, Telefono, P.IVA/CF, IBAN, Note e Attivo, riconosciute anche con sinonimi (per esempio Partita IVA, Nome fornitore, Stato): valida la ragione sociale obbligatoria, l'email e il valore Attivo (Sì/No, Attivo/Non attivo, 1/0) e mostra un'anteprima con righe valide, avvisi, scarti e possibili duplicati per ragione sociale o P.IVA/CF già presenti in `suppliers`; «Conferma importazione» crea i fornitori in `suppliers` con audit `fornitore.importa`. Funzioni pure in `src/lib/supplier-import.ts`, test in `tests/supplier-import.test.ts`.
6. I pulsanti CSV e XLSX della sezione «Fornitori registrati» scaricano da `/api/export/fornitori` (permesso `payments.manage`) l'elenco dei fornitori con ragione sociale, referente, email, telefono, P.IVA/CF, IBAN, note, stato attivo, totale speso e numero movimenti, applicando gli stessi filtri `q` e `stato` della pagina; il totale e i movimenti sono calcolati con `buildSupplierSummaries` come nella pagina e le righe sono filtrate con `filterSuppliersForList`. Funzioni pure e colonne in `src/lib/suppliers-export.ts` (`buildSuppliersExport`), test in `tests/suppliers-export.test.ts`.
- **Attività aperte**: creazione, modifica, eliminazione, importazione, download e resa mobile dell'anagrafica non sono state provate dal vivo con Firestore reale in questo ambiente.

**Pagamento online con Stripe (opzionale)**

Seguire la sezione «Pagamenti online (Stripe Checkout)» per chiavi, webhook e abilitazione. Dal punto di vista del ciclo: il webhook `/api/webhooks/stripe` verifica la firma, usa l'id deterministico `stripe_<sessionId>` (un secondo evento sulla stessa sessione non crea un altro pagamento), assegna il numero ricevuta nella stessa transazione, aggiorna tesseramento/quota o ordine e scrive `pagamento.stripe` e `pagamento.ricevuta-numero` nel registro attività; gli eventi di sessione scaduta o fallita scrivono `pagamento.stripe-scaduto` / `pagamento.stripe-fallito` senza cambiare lo stato del dovuto.

**Controlli e riferimenti**: Gestione → Pagamenti (`/gestione/pagamenti`) elenca e filtra i pagamenti, con stampa ricevuta e pulsanti CSV/XLSX; «Prima nota», «Riepilogo incassi» e «Certificazione 730» usano gli stessi dati con i rispettivi export. Voci di audit: `pagamento.registra`, `pagamento.ricevuta-numero`, `tesseramento.rate` (piano rate) e le voci Stripe. File: `src/app/actions.ts` (`adminRecordPaymentAction`, `saveMembershipInstallmentsAction`, `recordMembershipInstallmentAction`, `startStripeCheckoutAction`), `src/lib/payment-balance.ts`, `src/lib/payment-recording.ts`, `src/lib/receipt-numbering.ts`, `src/lib/receipt-uniqueness.ts`, `src/lib/membership-installments.ts`, `src/lib/payment-receipt.ts`, `src/lib/accounting-export.ts`, `src/lib/prima-nota-server.ts`, `src/app/api/webhooks/stripe/route.ts`, `src/app/gestione/pagamenti/**`, `src/app/area/ricevute/[id]/page.tsx`. Test: `tests/payment-balance.test.ts`, `tests/receipt-numbering.test.ts`, `tests/receipt-uniqueness.test.ts`, `tests/payment-receipt.test.ts`, `tests/membership-installments.test.ts`, `tests/stripe.test.ts`, `tests/payment-summary.test.ts`, `tests/tax-certificate.test.ts`, `tests/accounting-export.test.ts`.

**Attività aperte**: la prova live di un incasso reale con sessione staff dopo le ultime modifiche (pagamento parziale, saldo, doppio invio, ricevuta unica) è in `docs/STATUS.md` §4 (P0); Stripe Checkout non è stato provato con chiavi di test né con pagamenti reali.

**Confronto tra due anni nel bilancio**

1. Aprire Gestione → Pagamenti → «Bilancio» (`/gestione/pagamenti/bilancio`, permesso `payments.manage`): il selettore «Anno» sceglie l'anno principale, «Confronta con anno» (predefinito l'anno precedente) il secondo anno da confrontare e «Dal mese»/«Al mese» (predefiniti gennaio e dicembre) il periodo dell'anno a cui limitare i dati; tutti restano compilati dopo l'invio.
2. La pagina mostra il riepilogo affiancato dei due anni con Incassato, Spese e Saldo, differenze in euro e percentuale (calcolate come anno principale meno anno di confronto), i totali delle spese per categoria affiancati e le variazioni mese per mese di incassi, spese e saldo, limitati ai mesi del periodo scelto in entrambi gli anni.
3. I calcoli sono in `buildAnnualBalanceComparison` (`src/lib/annual-balance-compare.ts`, test `tests/annual-balance-compare.test.ts`), che riusa `buildAnnualBalance` di `src/lib/annual-balance.ts`; entrambe accettano `fromMonth`/`toMonth` normalizzati da `normalizeBalancePeriod` (`src/lib/annual-balance-period.ts`, con `monthInBalancePeriod` e `balancePeriodLabel`, test `tests/annual-balance-period.test.ts`). I pulsanti «CSV confronto» e «XLSX confronto» accanto agli export del bilancio scaricano da `/api/export/bilancio?anno=…&confronta=…&dal=…&al=…` (permesso `payments.manage`) tre sezioni/fogli con il riepilogo affiancato e le differenze, le spese per categoria e le variazioni mensili limitati ai mesi del periodo (`src/lib/annual-balance-export.ts`, test `tests/annual-balance-compare-export.test.ts`); anche gli export CSV/XLSX del solo anno accettano `dal`/`al` e, quando mancano o non sono validi, restano sull'anno intero. Le stampe del bilancio e del confronto accettano gli stessi parametri `dal`/`al` e limitano il foglio al periodo scelto.
- **Attività aperte**: il confronto, il filtro per periodo, il download degli export e la stampa con dati Firestore reali non sono stati provati dal vivo in questo ambiente.

**Stampa del confronto tra due anni**

1. Da Gestione → Pagamenti → «Bilancio» premere «Stampa confronto» (oppure aprire `/gestione/pagamenti/bilancio/confronto/stampa?anno=…&confronta=…&dal=…&al=…`, permesso `payments.manage`) e scegliere Anno e Confronta con anno dai selettori; `dal`/`al` (mesi del periodo, predefiniti gennaio e dicembre) vengono normalizzati con `normalizeBalancePeriod` e conservati nel modulo e nel link di ritorno a Bilancio.
2. La pagina compone con `buildAnnualBalanceComparePrint` (`src/lib/annual-balance-compare-print.ts`, test `tests/annual-balance-compare-print.test.ts`) un foglio A4 verticale in bianco e nero con intestazione logo PB e nome del club, titolo «Confronto bilancio – anni …», riepilogo affiancato Incassato/Spese/Saldo con differenze in euro e percentuale, spese per categoria affiancate, variazioni per mese e nota «Documento gestionale non fiscale»; i mesi, le categorie e il riepilogo sono limitati al periodo scelto e, senza `dal`/`al` validi, restano sull'anno intero; lo stile è in `src/app/globals.css`.
3. Il pulsante «Stampa confronto» apre la finestra di stampa del browser (anche salvataggio in PDF) e viene nascosto in stampa insieme ai menu e al link di ritorno a Bilancio.
- **Attività aperte**: resa di stampa reale, salvataggio PDF e verifica con dati Firestore reali non eseguiti in questo ambiente.

**Stampa del bilancio annuale**

1. Da Gestione → Pagamenti → «Bilancio» premere «Stampa bilancio» (oppure aprire `/gestione/pagamenti/bilancio/stampa?anno=…&dal=…&al=…`, permesso `payments.manage`) e scegliere l'anno dal selettore; `dal`/`al` (mesi del periodo, predefiniti gennaio e dicembre) vengono normalizzati con `normalizeBalancePeriod` e conservati nel modulo e nel link di ritorno a Bilancio.
2. La pagina compone un foglio A4 verticale in bianco e nero con `buildAnnualBalancePrint` (`src/lib/annual-balance-print.ts`, test `tests/annual-balance-print.test.ts`): intestazione con logo e nome del club, titolo «Bilancio incassi e spese – anno …», riepilogo Incassato/Speso/Saldo (saldo negativo in rosso), tabella dei mesi del periodo scelto, spese per categoria, confronto con l'anno precedente e nota «Documento gestionale non fiscale»; senza `dal`/`al` validi il foglio resta sull'anno intero.
3. Il pulsante «Stampa bilancio» apre la finestra di stampa del browser (anche salvataggio in PDF) e viene nascosto in stampa insieme ai menu e al link di ritorno a Bilancio.

### 4. Invio email e notifiche

**Configurare il provider email**

1. Scegliere un provider e inserire la chiave nelle variabili d'ambiente dell'hosting: `SENDGRID_API_KEY`, `BREVO_API_KEY` o `RESEND_API_KEY`. L'ordine di priorità è SendGrid → Brevo → Resend (`emailProviderFromEnv` in `src/lib/email-payload.ts`): se sono presenti più chiavi vince la prima.
2. Impostare il mittente: `SENDGRID_FROM_EMAIL` (usata anche per Brevo) oppure `RESEND_FROM_EMAIL`, con ripiego su `EMAIL_FROM`; il nome mittente viene da `SENDGRID_FROM_NAME`/`RESEND_FROM_NAME` (`sendEmailNow` in `src/lib/notifications.ts`). Il dominio/mittente deve essere verificato nel provider: con Resend senza dominio verificato il mittente predefinito è `onboarding@resend.dev`, che consegna solo all'indirizzo dell'account. In Gestione → Impostazioni → Email impostare lo stesso indirizzo in «Email mittente», il nome e l'eventuale «Reply-to»: questi valori stanno in `settings/email` e sono usati per il reply-to, il contatto VAPID, i test e i controlli di configurazione; mantenerli allineati alle variabili d'ambiente.
3. Inviare una prova: Gestione → Comunicazioni (`/gestione/comunicazioni`, permesso `communications.send`), compilare titolo e testo, indicare un indirizzo in «Email per il test» (predefinito: la propria email) e premere «Invia test a me». `sendTestEmail` chiama direttamente il provider e la pagina mostra «Email di prova inviata al tuo indirizzo.» oppure l'errore.

**Inviare una comunicazione**

1. In Gestione → Comunicazioni compilare titolo, oggetto, testo Markdown semplice, **Tipo di comunicazione** (`informativa`, `servizio`, `marketing`) e **Destinatari** (Soci, Soci + mailing list, Solo mailing list, Solo staff) con i filtri disponibili (stato soci, certificato, quota non pagata, tag, evento) o un segmento salvato. Nella sezione «Allegati» si possono aggiungere fino a 3 documenti PDF (massimo 10 MB ciascuno, archivio `media/`): compaiono nell'anteprima e nell'email con nome e link di download da `/api/media`; i riferimenti finiscono in `messages.attachments` e gli allegati orfani si eliminano dal composer.
2. Scegliere i **Canali**: email, centro notifiche interno, Telegram personale, push web, canale Telegram del club. Per il marketing l'invio è solo email: `dispatchCampaign` forza il canale email e `shouldDeliver` ammette solo soci con `email_marketing` attivo o iscritti confermati alla mailing list; le email marketing includono il link di disiscrizione firmato e gli header `List-Unsubscribe` / `List-Unsubscribe-Post` (`src/lib/email-payload.ts`). Le email di servizio rispettano la preferenza `email_service`; notifiche interne, Telegram e push rispettano le rispettive preferenze; Telegram richiede un collegamento attivo, push una sottoscrizione attiva, il canale Telegram un ID canale configurato e categoria non marketing.
3. Scegliere l'invio: «Invia ora» accoda una consegna per destinatario e canale in `message_deliveries` e prova subito a elaborarne una parte (`queueBulkMessage`, `processQueue(40)`); «Programma» richiede data e ora e, se la data è oltre un minuto nel futuro, crea il messaggio in stato `programmata`, che il cron rilascia alla scadenza (`releaseScheduledMessages`); altrimenti invia subito. «Invia ora» e «Programma» scrivono la voce di audit `comunicazione.invia`.
4. Elaborazione della coda: ogni consegna passa da `in_coda` a `in_corso` con una transazione di presa in carico (`claimDueDeliveries`), così cron e «Esegui ciclo ora» non inviano due volte la stessa consegna; una presa in carico rimasta appesa torna in coda dopo 15 minuti (`src/lib/queue-claim.ts`). In caso di errore `attempts` cresce e `lastError` viene salvato; al terzo tentativo la consegna diventa `fallita`. Il ciclo cron elabora fino a 60 consegne per esecuzione (`runCronCycle` in `src/lib/cron-cycle.ts`).
5. Controllare l'esito in Gestione → Comunicazioni: la tabella «Comunicazioni inviate» mostra stato, inviate/totali, fallite e in coda; la sezione «Consegne da controllare» elenca le consegne `fallita` o in coda con tentativi falliti e il relativo `lastError` (letto da `message_deliveries`). Se manca la chiave del provider o il mittente, l'errore è visibile qui e nel messaggio di `sendEmailNow`.
6. Per far girare subito coda, messaggi programmati e promemoria: Impostazioni → Sistema → «Esegui ciclo ora» (`runCronNowAction`, permesso `settings.manage`), che esegue `runCronCycle()` e riporta il riepilogo; in alternativa il cron esterno chiama `POST /api/cron/run` con header `x-cron-secret` uguale a `settings/system.cron_secret` (401 se errato). Dettagli in «Cron».

**Digest settimanale staff**

1. In Gestione → Impostazioni → Promemoria (`settings.manage`) impostare «Digest settimanale staff» su «Settimanale» e scegliere il giorno (predefinito spento, lunedì). Le impostazioni stanno in `settings/reminders` (`staff_digest_frequency`, `staff_digest_day`).
2. Il cron (`runStaffDigest` in `src/lib/staff-digest-server.ts`, richiamato da `runCronCycle` e quindi da `/api/cron/run` e «Esegui ciclo ora») alle scadenze calcola il riepilogo dei prossimi 30 giorni: certificati approvati in scadenza, tesseramenti attivi in scadenza, quote/rate in scadenza, iscrizioni a eventi in programma e ordini vestiario aperti (ordinati o pronti per il ritiro). Usa la coda notifiche (`queueBulkMessage`) e registra la settimana ISO in `reminder_dispatches` (`ruleKey: staff_weekly_digest`) per non inviarlo due volte.
3. I destinatari sono gli utenti con i permessi pertinenti: `certificates.verify` per i certificati, `memberships.manage` per tesseramenti e quote, `payments.manage` per le quote, `events.manage` per gli eventi, `clothing.manage` per il vestiario; ciascun destinatario riceve solo le sezioni consentite dai suoi permessi e la lettura dei permessi è fail-closed. L'amministratore riceve tutte le sezioni.
4. L'anteprima completa è in Gestione → Comunicazioni → «Digest settimanale staff», con conteggi, destinatari e sezioni; l'invio viene registrato nel registro attività con azione `comunicazione.digest-staff` e le consegne compaiono in «Comunicazioni inviate». La composizione è in `src/lib/staff-digest.ts` (test `tests/staff-digest.test.ts`).
- **Attività aperte**: invio reale del digest con provider email e cron schedulato non verificati dal vivo.

**Riepilogo mensile spese**

1. In Gestione → Impostazioni → Promemoria (`settings.manage`) attivare «Riepilogo mensile spese» (spento di default). L'opzione sta in `settings/reminders` (`expense_monthly_digest`).
2. Il cron (`runExpenseDigest` in `src/lib/expense-digest-server.ts`, richiamato da `runCronCycle` e quindi da `/api/cron/run` e «Esegui ciclo ora») il primo giorno del mese riepiloga il mese precedente con totale spese, numero movimenti, totali per categoria, stato dei budget mensili e fornitori principali (`buildExpenseDigest` e `buildExpenseDigestMessage` in `src/lib/expense-digest.ts`; lo stato dei budget usa `buildExpenseBudgetSummary` con i dati di `settings/expense_budgets`, evidenzia le categorie che hanno superato il budget con budget, speso e residuo e salta la sezione quando nessun budget è impostato). Usa la coda notifiche (`queueBulkMessage`, solo email, categoria `servizio`) e registra il mese in `reminder_dispatches` (`ruleKey: expense_monthly_digest`, `entityType: month`, `entityId`/`dueKey` uguali al mese riepilogato `AAAA-MM`) per inviarlo una sola volta.
3. I destinatari sono gli utenti con permesso `settings.manage` (l'amministratore incluso), deduplicati per email; la lettura dei permessi è fail-closed. L'invio scrive l'audit `spesa.digest-mensile` e le consegne compaiono in Gestione → Comunicazioni inviate. Test unitari in `tests/expense-digest.test.ts`.
4. L'anteprima completa è in Gestione → Comunicazioni → «Riepilogo mensile spese» (`loadExpenseDigestPreview` in `src/lib/expense-digest-server.ts`): mostra stato dell'opzione, mese riepilogato, totale, movimenti, categorie, stato dei budget mensili (nascosto se nessun budget è impostato), fornitori principali, destinatari e testo dell'email senza inviare nulla.
- **Attività aperte**: invio reale del riepilogo con provider email e cron schedulato non verificati dal vivo in questo ambiente.

**Bilancio annuale agli amministratori**

1. In Gestione → Impostazioni → Promemoria (`settings.manage`) attivare «Bilancio annuale» (spento di default). L'opzione sta in `settings/reminders` (`annual_balance_digest`).
2. Il cron (`runAnnualBalanceDigest` in `src/lib/annual-balance-digest-server.ts`, richiamato da `runCronCycle` e quindi da `/api/cron/run` e «Esegui ciclo ora») il primo gennaio riepiloga l'anno precedente con incassi dalla prima nota, spese, saldo, totali per categoria e confronto con l'anno prima (`buildAnnualBalanceDigest` e `buildAnnualBalanceDigestMessage` in `src/lib/annual-balance-digest.ts`, che riusano `buildAnnualBalance` di `src/lib/annual-balance.ts`). Usa la coda notifiche (`queueBulkMessage`, solo email, categoria `servizio`) e registra l'anno in `reminder_dispatches` (`ruleKey: bilancio_annuale_digest`, `entityType: year`, `entityId`/`dueKey` uguali all'anno riepilogato `AAAA`) per inviarlo una sola volta.
3. I destinatari sono gli utenti con permesso `settings.manage` (l'amministratore incluso), deduplicati per email tramite `resolveExpenseDigestRecipients` di `src/lib/expense-digest.ts`; la lettura dei permessi è fail-closed. L'invio scrive l'audit `spesa.bilancio-annuale` e le consegne compaiono in Gestione → Comunicazioni inviate. Test unitari in `tests/annual-balance-digest.test.ts`.
- **Attività aperte**: invio reale del bilancio con provider email e cron schedulato del primo gennaio non verificati dal vivo in questo ambiente.

**Promozione dalla lista d'attesa**

1. Quando un'iscrizione confermata viene annullata (`cancelRegistrationAction` in `src/app/actions.ts`), il primo iscritto in `lista_attesa` per ordine di iscrizione viene promosso a confermata (`selectFirstWaitlisted` in `src/lib/waitlist-promotion.ts`).
2. Oltre alla notifica in-app esistente, l'iscritto promosso riceve via coda notifiche (`queueBulkMessage`, solo email, categoria `servizio`) un'email con titolo dell'evento, data e ora in Europe/Rome, luogo e link alla pagina pubblica (`buildWaitlistPromotionEmail`). Se il socio non ha un'email valida l'email viene saltata; l'operazione scrive l'audit `evento.lista-attesa-promosso` con l'esito dell'accodamento. Test unitari in `tests/waitlist-promotion.test.ts`.
- **Attività aperte**: invio reale dell'email con provider configurato non verificato dal vivo in questo ambiente.

**Promemoria eventi**

1. Il cron (`runEventReminders` in `src/lib/event-reminders-server.ts`, richiamato da `runCronCycle` e quindi da `/api/cron/run` e «Esegui ciclo ora») seleziona gli eventi pubblicati che iniziano entro le prossime 48 ore, saltando bozze, eventi annullati, passati o senza data valida.
2. Per ogni evento invia via coda notifiche (`queueBulkMessage`, canali `inapp` e `email`, categoria `servizio`) un promemoria agli iscritti con stato `confermata` che hanno email, account collegato o tutore con email; la composizione in `src/lib/event-reminders.ts` include titolo, data e ora in Europe/Rome, luogo e link alla pagina pubblica dell'evento.
3. La deduplica avviene in `reminder_dispatches` con `ruleKey: event_reminder`, `entityType: event`, `entityId` dell'evento e `dueKey` uguale all'inizio canonico dell'evento; ogni invio riuscito o fallito scrive la voce di audit `evento.promemoria`. Le consegne compaiono in Gestione → Comunicazioni inviate.
4. **Attività aperte**: invio reale con un evento pubblicato e provider email configurato non verificati dal vivo in questo ambiente.

**Avviso modifiche evento**

1. Quando dalla scheda evento (`saveEventAction`) si salva un evento pubblicato modificando data/ora di inizio, data/ora di fine o luogo (nome o indirizzo), il sistema confronta la versione precedente con quella nuova con `detectEventChanges` in `src/lib/event-change-notices.ts`. Se nulla è cambiato o l'evento non è pubblicato prima e dopo, non invia nulla; se non ci sono iscritti confermati contattabili, salta l'invio.
2. Per gli iscritti confermati accoda via coda notifiche (`queueBulkMessage`, canali `inapp` e `email`, categoria `servizio`) un avviso con i valori precedenti e nuovi (data e ora in Europe/Rome) e il link all'evento; l'esito del salvataggio nella pagina Eventi mostra quanti iscritti sono stati avvisati.
3. Ogni avviso inviato o fallito scrive la voce di audit `evento.avviso-modifica` con le modifiche e il numero di iscritti. La composizione del messaggio è in `src/lib/event-change-notices.ts` (test `tests/event-change-notices.test.ts`), l'invio in `src/lib/event-change-server.ts`.

**Webhook email (rimbalzi, disiscrizioni, aperture e click)**

1. L'URL da registrare nel provider è `{APP_URL}/api/webhooks/brevo?token={brevo_webhook_secret}` (lo mostra Impostazioni → Sistema); la stessa route accetta anche gli eventi SendGrid. Il token è `settings/system.sendgrid_webhook_secret` o `brevo_webhook_secret` (condivisi); un token errato dà 401. Si può configurare a mano nel pannello del provider oppure con «Allinea tutti i servizi» (sezione «Allineamento servizi»).
2. Eventi gestiti: rimbalzi duri, bloccati, spam, email non valide e disiscrizioni disiscrivono l'iscritto alla mailing list, disattivano `email_marketing` del socio e segnano le consegne come `fallita`; rimbalzi soft/deferred annotano l'errore senza disiscrivere. Ogni evento scrive `email.webhook` nel registro attività con attore «Webhook email».
3. Aperture e click aggiornano in transazione `openedAt`/`clickedAt` e i contatori della consegna trovata tramite `deliveryId` (o l'ultima email inviata a quell'indirizzo) e ricalcolano le statistiche del messaggio (`src/lib/communication-metrics.ts`).

**Telegram, push web e notifiche interne**

- **Telegram**: inserire `TELEGRAM_BOT_TOKEN` (e facoltativamente `TELEGRAM_BOT_USERNAME`) nell'hosting; in Impostazioni → Telegram impostare l'ID del canale (il bot deve essere amministratore del canale) e premere «Attiva / verifica webhook Telegram» (`setupTelegramAction`), che imposta `setWebhook` verso `/api/telegram/webhook` con `secret_token` = `settings/system.telegram_webhook_secret`. Il socio collega il proprio account da Area soci → Preferenze → «Genera codice di collegamento» e inviando `/start CODICE` al bot; può scollegarsi dalla stessa pagina.
- **Push web**: le chiavi VAPID sono generate dal bootstrap in `settings/system`; il socio attiva le notifiche da Area soci → Preferenze (serve HTTPS; su iPhone/iPad il sito deve essere aggiunto alla schermata Home, iOS 16.4+). Le sottoscrizioni con risposta 404/410 vengono disattivate automaticamente (`src/lib/notifications.ts`).
- **Notifiche interne**: il canale `inapp` crea un documento in `notifications` visibile nel centro notifiche dell'area soci; il socio può segnarle lette e gestire le preferenze in Preferenze (`savePreferencesAction`, `markNotificationsReadAction`).

**Invii di account fuori dalla coda**: verifica email, reset password, conferma mailing e approvazione certificato usano `sendEmailNow` direttamente; l'invito operatore passa dalla coda notifiche. L'errore può essere mostrato nella pagina oppure finire nei log del server a seconda dell'azione (`src/app/actions.ts`, `src/lib/notifications.ts`); verificare sempre lo stato del provider e i log.

**Riferimenti**: `src/lib/notifications.ts`, `src/lib/email-payload.ts`, `src/lib/communication-metrics.ts`, `src/lib/queue-claim.ts`, `src/lib/cron-cycle.ts`, `src/lib/reminders.ts`, `src/lib/staff-digest.ts`, `src/lib/staff-digest-server.ts`, `src/lib/expense-digest.ts`, `src/lib/expense-digest-server.ts`, `src/app/actions.ts` (`sendCampaignAction`, `runCronNowAction`, `setupTelegramAction`), `src/app/gestione/comunicazioni/page.tsx`, `src/app/api/cron/run/route.ts`, `src/app/api/webhooks/brevo/route.ts`, `src/app/api/telegram/webhook/route.ts`, `src/app/area/preferenze/page.tsx`. Test: `tests/email-payload.test.ts`, `tests/queue-claim.test.ts`, `tests/communication-metrics.test.ts`, `tests/communication-images.test.ts`, `tests/membership-reminder.test.ts`, `tests/membership-reminder-bulk.test.ts`, `tests/staff-digest.test.ts`, `tests/expense-digest.test.ts`, `tests/webhook-sync.test.ts`, `tests/services-check.test.ts`.

**Attività aperte**: invio email reale con dominio verificato, webhook email reale, Telegram e push su dispositivo reale non sono verificati (`docs/STATUS.md` §4); il provider attualmente configurato è Resend con dominio non verificato. Non esiste un pulsante di retry manuale di una singola consegna: una consegna `fallita` resta visibile in «Consegne da controllare» e va gestita correggendo la configurazione o reinviando la comunicazione.

### 5. Backup e ripristino

**Backup manuale**

1. Aprire Gestione → Impostazioni → **Backup completo** (`settings.manage`). La scheda mostra l'ultimo backup riuscito, la dimensione, i documenti e i file.
2. Premere «Scarica backup completo»: `GET /api/backup` costruisce uno ZIP con `manifest.json`, `data.ndjson` (tutte le collezioni di `COLLECTIONS`, una riga per documento, segreti oscurati) e i file di `media/` e `documents/` in `files/`, poi lo invia come allegato.
   - Se l'archivio S3 è configurato ma non risponde, il backup fallisce con errore 500 e non viene registrato come riuscito; se non è configurato, lo ZIP contiene solo i dati (`manifest.files.configured = false`).
   - A backup riuscito l'operazione aggiorna in `settings/system` i campi `last_backup_*` e scrive `backup.scarica` nel registro attività (`src/app/api/backup/route.ts`, `recordManualBackup`).
3. Conservare lo ZIP fuori dal provider e dall'hosting. Il file contiene dati personali dei soci (con segreti oscurati): trattarlo come dati sensibili.

**Backup pianificato**

1. Nella stessa scheda scegliere la frequenza in «Backup pianificato con il cron» (`off`, `daily`, `weekly`) e premere «Salva pianificazione».
2. Alla scadenza il ciclo cron (`runScheduledBackupIfDue` in `src/lib/backup-server.ts`) costruisce lo ZIP, lo salva nel bucket in `backups/` come `backup-AAAA...Z.zip` e cancella i più vecchi tenendo gli ultimi 7 (`BACKUP_KEEP`). Aggiorna `last_backup_key` e scrive `backup.pianificato`; in caso di errore salva `last_backup_status = "errore"`, `last_backup_error` e la voce `backup.errore`.
3. Il backup pianificato richiede l'archivio S3 configurato: senza di esso il tentativo viene registrato come non riuscito. Il download dell'ultimo pianificato è disponibile con «Scarica ultimo backup pianificato» (`GET /api/backup?ultimo=1`, 404 se non esiste un `last_backup_key` valido).

**Ripristino guidato**

1. **Prima di ripristinare** scaricare un backup aggiornato e, per dati reali, provare il ripristino in un ambiente isolato (vedi attività aperte).
2. In Impostazioni → Backup → «Ripristino guidato da backup» selezionare uno ZIP scaricato da questa sezione. Il browser legge in locale `manifest.json` e `data.ndjson` (nessun caricamento finché non si conferma) e mostra data, progetto, numero di documenti, collezioni e file; il file deve essere max 120 MB e avere `format: "pedale-bellariese-backup"` e versione supportata.
3. Scegliere cosa ripristinare: **Dati Firestore** (sovrascrive i documenti con lo stesso id; quelli non presenti nel backup restano) e/o **File del bucket** (`media/` e `documents/`, ricaricati con la stessa chiave). Scrivere `RIPRISTINA` nel campo di conferma e premere «Ripristina dal backup». Senza conferma esatta, senza file o senza almeno un'opzione selezionata l'API risponde 400; senza sessione 401; senza `settings.manage` 403.
4. Durante il ripristino il server valida lo ZIP, ripristina `settings/system` unendo i segreti attuali del server (i segnaposto oscurati vengono sostituiti dai valori correnti; quelli senza valore corrente vengono rimossi), ripristina gli altri documenti in lotti da 400 e i file con la stessa chiave. Collezioni o chiavi non riconosciute vengono saltate e riportate negli avvisi; a fine operazione svuota la cache dei contenuti, scrive `backup.ripristino` nel registro attività e la pagina mostra documenti/file ripristinati, saltati o falliti e gli avvisi.
5. **Cosa non viene ripristinato o incluso**: account Firebase Authentication (password, MFA, sessioni), segreti e variabili d'ambiente correnti, regole e indici Firestore (versionati nel repository), backup pianificati precedenti, file legacy su Firebase Storage non migrati. Vedi `BACKUP_INCLUDED` e `BACKUP_EXCLUDED` in `src/lib/backup.ts`.

**Riferimenti**: `src/lib/backup.ts`, `src/lib/backup-server.ts`, `src/app/api/backup/route.ts`, `src/app/api/backup/ripristino/route.ts`, `src/components/client/BackupRestoreWizard.tsx`, `src/app/gestione/impostazioni/page.tsx`, test `tests/backup.test.ts`, `tests/export-redact.test.ts`.

**Attività aperte**: prova completa di ripristino in ambiente isolato con confronto dati e file (`docs/STATUS.md` §4, P1); ripristino dei file con bucket popolato e su progetto separato non verificati dopo le ultime modifiche.

### 6. Gestione errori e registro attività

**Dove compaiono gli errori**

1. **Server Action e moduli**: le azioni catturano gli errori con `getErrorMessage` (`src/lib/utils.ts`), tornano alla pagina con `?errore=…` (o `?ok=…` in caso di successo) e la pagina mostra un avviso; gli errori di autenticazione sono tradotti in messaggi comprensibili da `friendlyAuthError` (per esempio email o password errati, email già registrata, troppi tentativi). I rate limit restituiscono «Troppi tentativi ravvicinati. Riprova tra N minuti.» (`src/lib/rate-limit.ts`; limiti in `RATE_LIMITS`, contatore condiviso in `rate_limits` con ripiego in memoria se Firestore non risponde).
2. **Pagine**: le pagine del gestionale e dell'area soci catturano gli errori di caricamento e li mostrano in un avviso, oppure usano contenuti di riserva (il sito pubblico usa `DEFAULT_SITE` e fallback in `src/lib/content.ts`, con l'errore nei log). Un errore di rendering apre `src/app/error.tsx` («Qualcosa è andato storto», con «Riprova» e «Torna alla home»); una pagina inesistente mostra `src/app/not-found.tsx`.
3. **API**: le route rispondono con stati espliciti: 401 senza sessione, 403 senza permesso, 400 per richiesta non valida, 404 per risorsa mancante, 500 per errore interno. Per i webhook: email 401 se il token non corrisponde (e 200 con eventuale `skipped` per corpo vuoto/non valido), Stripe 503 se manca `STRIPE_WEBHOOK_SECRET`, 400 se la firma non è valida, 500 sugli errori temporanei per far riprovare Stripe.
4. **Salute dell'app**: `GET /api/health` risponde 200 con `ok: true` e lo stato dei componenti (`backendConfigured`, `storageConfigured`, `storageMissing`, `components.firestore` = `ok`/`errore`/`non-configurato`, `components.storage`); il probe Firestore ha un timeout di 3 secondi. `GET /api/ping` è il keepalive. Non sono configurati Sentry né uptime esterno (`docs/STATUS.md` §5).
5. **Log e diagnostica**: i log del servizio di hosting riportano i `console.warn`/`console.error` dell'app (per esempio `[auth]`, `[audit]`, `[cron]`, `[backup]`, `[queue]`, `[stripe webhook]`, `[csp]`). Le violazioni CSP arrivano a `POST /api/csp-report` (nessuna autenticazione, rate limit, corpo massimo 8 KB, log troncato a 500 caratteri di `documentUri`, `violatedDirective`, `blockedUri`, `disposition`). Le pagine Gestione → **Messa in esercizio** e Impostazioni → Sistema mostrano gli stati di configurazione e i controlli live.

**Percorso di diagnosi**

1. Riprodurre il problema e annotare pagina o azione, ora, utente e messaggio mostrato (o `?errore=…` nell'indirizzo).
2. Se riguarda configurazione o servizi, aprire `/api/health` (backend e storage) e Gestione → Messa in esercizio → «Esegui verifica»; controllare nella scheda di hosting le variabili d'ambiente richiamate in `.env.example` (dopo una modifica alle variabili ridistribuire o riavviare).
3. Cercare nei log dell'hosting la riga corrispondente all'ora del problema (i prefissi tra parentesi quadre indicano il modulo). Per problemi di invio controllare Gestione → Comunicazioni → «Consegne da controllare»; per il backup la scheda Impostazioni → Backup; per i permessi l'avviso «Permessi non verificabili» e le letture di `user_roles`/`role_permissions` (fail-closed con timeout a 5 secondi).
4. Aprire Gestione → **Registro attività** e filtrare per data e azione per capire quali operazioni sono andate a buon fine e quali no; i dati parziali o le operazioni bloccate a metà si leggono insieme allo stato del documento nelle pagine di dettaglio.
5. Applicare il rimedio dalla tabella «Problemi comuni» (sotto) o dalla sezione del servizio interessato; dopo la correzione ripetere la prova e verificare che l'audit registri l'esito corretto.

**Registro attività**

1. Le operazioni sensibili chiamano `logAudit()` (`src/lib/audit.ts`), che scrive in `audit_log` i campi `actorUserId`, `actorName` (predefinito «Sistema»), `action`, `entityType`, `entityId`, `summary` (max 250 caratteri), `metadata` (JSON) e `createdAt` (ISO). La scrittura è best-effort: se l'audit fallisce l'operazione prosegue e l'errore finisce nei log con `[audit]`.
2. Esempi di azioni presenti nel codice: `pagamento.registra`, `pagamento.ricevuta-numero`, `pagamento.stripe`, `pagamento.stripe-scaduto`, `pagamento.stripe-fallito`, `backup.scarica`, `backup.pianificato`, `backup.errore`, `backup.ripristino`, `email.webhook`, `comunicazione.invia`, `comunicazione.digest-staff`, `spesa.digest-mensile`, `utente.invito`, `utente.invito-revocato`, `utente.invito-rigenerato`, `utente.operatore`, `utente.ruolo-rimosso`, `ruolo.crea`, `ruolo.permessi`, `stagione.chiusura`, `evento.promemoria`, `evento.avviso-modifica`, `spesa.crea`, `spesa.modifica`, `spesa.elimina`, `sistema.cron`, `sistema.segreto-ruotato`, `documento.download`, `certificato.download`, `auth.mfa`.
3. Consultazione: Gestione → Registro attività (`/gestione/audit`, permesso `audit.read`) carica fino a 1000 voci, le ordina dalla più recente e applica i filtri: **Dal**/**Al** (giorni di calendario Europe/Rome), **Azione** e **Operatore** (ricerca testuale senza distinzione di maiuscole/minuscole). La pagina mostra al massimo 300 righe e avvisa quando ce ne sono altre; «Azzera filtri» riporta all'elenco completo.
4. Export: i pulsanti CSV e XLSX scaricano `/api/export/audit` (permesso `audit.read`) con tutte le righe caricate (fino a 1000), ordinate dalla più recente, non solo le 300 mostrate. I link di export della pagina non passano i filtri correnti: il file esportato non è filtrato per data, azione o operatore. Per un'estrazione filtrata serve filtrare il file o usare una query dedicata (miglioramento da valutare).
5. Il registro non ha un'azione di modifica o cancellazione dall'interfaccia e il ciclo cron non lo ripulisce (`src/lib/cron-cycle.ts`); la conservazione dipende dai dati Firestore e dai backup.

**Riferimenti**: `src/lib/audit.ts`, `src/lib/audit-filters.ts`, `src/lib/audit-export.ts`, `src/app/gestione/audit/page.tsx`, `src/app/api/export/[lista]/route.ts`, `src/app/error.tsx`, `src/app/not-found.tsx`, `src/app/api/health/route.ts`, `src/app/api/csp-report/route.ts`, `src/lib/utils.ts`, `src/lib/rate-limit.ts`, `src/app/actions.ts`. Test: `tests/audit-filters.test.ts`, `tests/audit-export.test.ts`, `tests/setup-check.test.ts`, `tests/csp.test.ts`.

**Attività aperte**: l'export del registro non applica i filtri della pagina; non sono configurati Sentry né monitoraggio uptime esterno; la consultazione live del registro e degli export non è stata eseguita in questo ambiente (le verifiche sono su codice e test unitari).

### 7. Rendiconto pubblico (/trasparenza)

1. In Gestione → Impostazioni → Sito pubblico attivare «Rendiconto pubblico» (spento di default) e, se serve, compilare la nota del club; i campi stanno in `settings/site` (`public_balance_enabled`, `public_balance_note`) e si salvano con «Salva impostazioni sito» (permesso `settings.manage`). Il salvataggio invalida la cache `site`, quindi footer e pagina si aggiornano subito.
2. Quando è attivo, il footer del sito mostra il link «Rendiconto annuale» e la pagina pubblica `/trasparenza` mostra incassi dalla prima nota, spese, saldo e spese per categoria (con percentuale) dell'anno scelto, con selettore anno; nessun dato personale viene pubblicato. Se l'opzione è spenta o non ci sono incassi/spese registrati, la pagina mostra «Rendiconto non disponibile».
3. La composizione è in `buildPublicBalanceReport` e `normalizePublicBalanceSettings` (`src/lib/public-balance.ts`, test `tests/public-balance.test.ts`); la pagina riusa `buildAnnualBalance` e `loadPrimaNota`. La pagina è in `src/app/(sito)/trasparenza/page.tsx` e il link condizionale nel footer in `src/components/site/SiteChrome.tsx`.
4. Da Gestione → Pagamenti → Bilancio il pulsante «Invia rendiconto ai soci» (permesso `payments.manage`) invia il rendiconto dell'anno selezionato tramite la coda notifiche: email e notifica in-app ai soci attivi con email valida, con link a `/trasparenza?anno=…`, Incassato/Spese/Saldo e nota del club. Se il rendiconto pubblico è spento la pagina mostra un avviso con il link a Gestione → Impostazioni. Ogni socio ricevuto è registrato in `reminder_dispatches` (`ruleKey: rendiconto_annuale_soci`, `entityType: member`, `entityId` del socio, `dueKey` uguale all'anno): i successivi invii per lo stesso anno contano chi è già stato raggiunto e saltano chi non ha un'email valida; l'esito mostra inviati, già inviati e saltati e scrive l'audit `rendiconto.invio-soci`. Selezione destinatari, messaggio e riepilogo sono funzioni pure in `src/lib/public-balance-send.ts` (test `tests/public-balance-send.test.ts`).
- **Attività aperte**: pubblicazione e verifica dal vivo della pagina con dati Firestore reali e del link nel footer non eseguite in questo ambiente; invio reale del rendiconto ai soci con provider email e Firestore non verificato dal vivo.

## Supabase (Postgres, Auth, Realtime, Edge Functions) — scaffold non usato per i dati del club

- **Progetto**: progetto Supabase in regione UE, lo stesso dell'archivio file; URL e chiave pubblicabile sono valori pubblici predefiniti in `src/lib/project-defaults.ts` e sovrascrivibili da ambiente. I dati del club restano su Firestore; il login resta Firebase.
- **Codice**: `src/lib/supabase/config.ts` (legge le variabili e i default), `client.ts` (browser, chiave pubblicabile), `server.ts` (cookie di sessione, pagine e Server Action), `admin.ts` (chiave secret, solo server, bypassa le RLS). `src/app/auth/callback/route.ts` serve solo se in futuro si attiva anche Supabase Auth.
- **Verifica**: aprire `/api/supabase/check` (solo lettura, permesso `settings.manage`): controlla che il progetto risponda (`/auth/v1/health`) e con `?table=nome&limit=3` legge alcune righe con la chiave pubblicabile (valgono le RLS). L'elenco delle tabelle richiede la chiave secret (la radice `/rest/v1/` rifiuta la chiave pubblicabile con 401) oppure `npx supabase db pull --dry-run`.
- **Variabili**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_JWKS_URL` (facoltative: URL e chiave pubblicabile hanno già i default in `src/lib/project-defaults.ts`), `SUPABASE_SECRET_KEY` (facoltativa: serve solo a `/api/supabase/check` per elencare le tabelle). In locale stanno in `.env.local` (ignorato da git e dall'immagine Docker).
- **CLI Supabase** (solo se si decide di usare il progetto dati):

  ```bash
  npm install
  npx supabase login
  npx supabase link --project-ref <project-ref>
  npx supabase db pull --dry-run     # mostra le tabelle del progetto senza scrivere
  ```

  Per una modifica al database: `npx supabase migration new <nome>`, poi `npx supabase db push --dry-run` e solo con l'ok del club `npx supabase db push --yes --remote`. Con `npx supabase config push --yes` si inviano le impostazioni di `supabase/config.toml` (Auth, bucket) e con `npx supabase functions deploy <nome>` le Edge Functions.
- **CSP**: `connect-src` consente `https://*.supabase.co` e `wss://*.supabase.co` (Realtime), anche se oggi il backend dati del club è Firestore.

## Archivio file (API S3)

L'archivio è qualunque servizio compatibile S3: cambiano solo i valori `S3_*`, non il codice. Provider scelto: **Supabase Storage**, bucket privato in regione UE; endpoint, regione e bucket hanno valori predefiniti pubblici in `src/lib/project-defaults.ts` e sono sovrascrivibili da ambiente. Non cambiare regione/provider senza una decisione esplicita.

- **Supabase Storage** (consigliato): nel progetto apri Storage → Buckets e crea un bucket **privato** (nessun accesso pubblico); poi Storage → S3 e genera una coppia di chiavi. I valori sono `S3_ENDPOINT=<endpoint S3 del progetto>`, `S3_REGION` = regione del progetto, `S3_BUCKET` = nome del bucket, `S3_ACCESS_KEY_ID` e `S3_SECRET_ACCESS_KEY` = la coppia generata. Guida: [Supabase S3 authentication](https://supabase.com/docs/guides/storage/s3/authentication).
- **Bucket corrente**: bucket privato (`public = false`), con limite 50 MiB per oggetto e MIME ammessi coerenti con l'app; si chiama con i default di `STORAGE_DEFAULTS`. La prova archivio in Messa in esercizio (upload/download media, documento privato, 401 senza sessione, audit) è stata eseguita il 2026-12-23; lo stato delle verifiche successive è in `docs/STATUS.md` §4.
- **La chiave S3 di Supabase è di progetto**, non di bucket: dà accesso a tutti i bucket del progetto e **bypassa le RLS**. Per questo vive solo nelle variabili d'ambiente del server e va ruotata se cambia il personale; se servisse un accesso ristretto a un bucket servirebbe un altro provider o un proxy.
- **Cloudflare R2** resta possibile con gli stessi nomi: `S3_ENDPOINT=<endpoint R2>`, `S3_REGION=auto`, e un token `Object Read & Write` limitato al bucket ([token R2](https://developers.cloudflare.com/r2/api/tokens/)). Richiede l'attivazione di R2 con una carta.
- I valori si inseriscono **solo** nelle variabili d'ambiente dell'hosting, mai in chat o nel repository. `S3_FORCE_PATH_STYLE` si lascia vuoto (default `true`), che è ciò che vogliono Supabase e R2.
- La pagina **Messa in esercizio** invia `HeadBucket` per verificare che le credenziali raggiungano il bucket; un controllo riuscito non dimostra che il bucket sia privato.
- `media/` è servito solo da `/api/media` per chiavi generate dal server e file consentiti (immagini e documenti PDF delle comunicazioni, questi ultimi scaricati con `Content-Disposition: attachment`). `documents/` contiene certificati, documenti e file temporanei; è accessibile solo tramite `/api/documenti`, con permesso/proprietario e audit. `backups/` contiene gli archivi pianificati e si scarica da `/api/backup?ultimo=1`. Le chiavi legacy Firebase non vengono risolte né migrate automaticamente.
- Il client S3 dell'app disattiva i checksum flessibili che l'SDK AWS aggiunge dal 3.729 (`requestChecksumCalculation` e `responseChecksumValidation` = `WHEN_REQUIRED`): R2 risponde `NotImplemented`, Supabase non accetta `Content-MD5`, e senza quelle opzioni ogni upload fallisce. Se un upload smette di funzionare con un errore sui checksum, è tornata la configurazione predefinita dell'SDK.

## Regole di sicurezza e indici

- **Dall'app**: Impostazioni → Sistema → «Distribuisci regole e indici». Crea un ruleset Firestore collegato alla release `cloud.firestore` e crea gli indici mancanti di `firestore.indexes.json` (gli altri vengono saltati; la costruzione può richiedere qualche minuto).
- **Permessi**: servono `firebaserules.*` (ruolo **Firebase Rules Admin**) e `datastore.indexes.create` (ruolo **Cloud Datastore Index Admin**), oppure **Firebase Admin** che li comprende. Attenzione: «Firebase Rules System» **non** basta. Con un 403 l'app lo dice nel messaggio d'errore.
- **Indici a campo singolo**: le voci di `firestore.indexes.json` con un solo campo non vengono inviate all'API (Firestore crea da solo gli indici a campo singolo); per cambiarli servono i `fieldOverrides`.
- **Verifica**: Gestione → Messa in esercizio → «Esegui verifica» legge l'API Firebase Rules e confronta le regole Firestore attive con il file del repository.
- **Stato (2026-12-21)**: regole Firestore pubblicate; i **16 indici composti** di `firestore.indexes.json` sono stati creati dalla Console e risultano tutti **Abilitato**. Gli indici a campo singolo non servono nel file.
- **Nell'immagine Docker** `firestore.rules` e `firestore.indexes.json` devono stare nella radice dell'app (il `Dockerfile` li copia); altrove si può indicare la cartella con `RULES_DIR`.
- Il comando e il workflow deployano solo `firestore:rules,firestore:indexes`; l'archivio file è server-side e non usa regole Firebase Storage.

## Backup e ripristino

- **Backup integrato**: Gestione → Impostazioni → Backup scarica lo ZIP completo (`manifest.json`, `data.ndjson` di tutte le collezioni con segreti oscurati, file `media/` e `documents/`), registra l'esito in `settings/system` e mostra l'ultimo backup riuscito anche in Messa in esercizio.
- **Pianificazione**: in Impostazioni → Backup si sceglie `off`, `daily` o `weekly`; il cron salva lo ZIP in `backups/` sul bucket S3 e conserva gli ultimi 7 archivi. `GET /api/backup?ultimo=1` scarica l'ultimo pianificato.
- **Ripristino**: `POST /api/backup/ripristino` (permesso `settings.manage`, conferma `RIPRISTINA`) ripristina dati e/o file; i segreti correnti di `settings/system` vengono preservati e le collezioni/chiavi sconosciute saltate con avvisi. Provare sempre il ripristino su ambiente isolato prima dei dati reali (vedi `docs/STATUS.md` §4).
- **Verifica in ambiente isolato**: piano, requisiti esatti e registro delle prove in `docs/QA_BACKUP.md` (`QA-BR-01`–`QA-BR-06`, attualmente `BLOCCATE` in attesa di due installazioni QA isolate con Firebase e bucket S3 separati).
- **Esclusioni**: account Firebase Authentication, segreti e variabili d'ambiente correnti, regole/indici (versionati nel repository), backup pianificati precedenti e file legacy Firebase Storage.
- **Export NDJSON**: `GET /api/export/completo` (permesso `settings.manage`, segreti oscurati) resta disponibile per consultazione/migrazione dei soli dati; un backup gestito Firestore con `gcloud firestore export` è un'alternativa facoltativa non configurata dall'app.

## Comunicazioni e code

- Coda: `message_deliveries` con stato `in_coda`. Un ciclo cron processa fino a 60 consegne; errori dopo 3 tentativi → `fallita`.
- Se la chiave del provider email (`SENDGRID_API_KEY`, `BREVO_API_KEY` o `RESEND_API_KEY`) o il mittente mancano, le consegne email falliscono e compaiono in Comunicazioni → «Consegne da controllare».
- Marketing: solo email, solo consensi, link di disiscrizione e header `List-Unsubscribe`.

## Cron

- Il ciclo chiama `POST {APP_URL}/api/cron/run` con header `x-cron-secret` (valore in `settings/system.cron_secret`): elabora code, promemoria di certificati/tessere/campagne, digest compleanni, digest settimanale staff, riepilogo mensile spese, bilancio annuale, pulizia dei file import, contatori scaduti e backup pianificato. Lo stesso ciclo completo si esegue dal pulsante «Esegui ciclo ora» in Impostazioni → Sistema.
- **Il job su Cloud Scheduler si crea dall'app**: Impostazioni → Sistema → «Distribuisci / aggiorna cron». Crea o aggiorna il job `pedale-cron` (regione di Firebase, default `europe-west1`) verso `/api/cron/run`, con schedule da `CRON_SCHEDULE` (default `0 * * * *`, ogni ora: minimo del piano Free) e il segreto corrente; «Aggiorna stato Scheduler» legge lo stato reale del job (active, paused, deploy_in_corso, non_distribuita, errore). Cloud Scheduler richiede un account di fatturazione Google Cloud: se l'API non è abilitata l'errore resta visibile nella scheda Scheduler e si usa la cron di GitHub Actions.
- Servono le chiavi Admin SDK configurate e `APP_URL` impostato. Se `APP_URL` o il segreto cron cambiano, premere di nuovo «Distribuisci / aggiorna cron»: il job viene ricreato con i nuovi valori.
- Rilancio manuale: Impostazioni → Sistema → «Esegui ciclo ora». Un servizio cron esterno gratuito resta un'alternativa (con lo stesso endpoint e segreto).
- **Alternativa senza Cloud Scheduler — GitHub Actions**: `.github/workflows/cron.yml` chiama `POST {APP_URL}/api/cron/run` con `x-cron-secret` ogni ora al minuto 17 (`17 * * * *`; o a mano da «Run workflow»). In GitHub → Settings → Secrets and variables → Actions servono il secret `CRON_SECRET` (il valore mostrato in Impostazioni → Sistema, scheda «Segreto cron») e la variable `APP_URL` (l'URL pubblico del sito). Su repository pubblica Actions è gratis. GitHub può ritardare la partenza e mette in pausa la pianificazione dopo 60 giorni senza attività nel repository; un commit che cambia la riga cron la riattiva. L'avvio orario lascia dormire il sito Render tra un ciclo e l'altro (le ore macchina gratuite sono condivise tra i servizi free dello spazio di lavoro) e il controllo «Cron» della Messa in esercizio resta pronto perché considera fresco l'ultimo ciclo entro 12 ore (`cronRunFresh`), e anche l'allineamento servizi considera allineato il cron quando il ciclo esterno è entro la finestra, anche se Cloud Scheduler è in errore o non configurato. Per tornare più frequente (e tenere il sito sempre sveglio) basta rimettere `*/10 * * * *` nella riga cron. Anche **cron-job.org** è un'alternativa senza codice: job `POST` verso lo stesso URL con l'header `x-cron-secret`.
- **Tenere sveglio il sito — GitHub Actions**: `.github/workflows/keepalive.yml` chiama `GET {APP_URL}/api/ping` (in origine ogni 5 minuti con `*/5 * * * *`, o a mano da «Run workflow»). La pianificazione è **sospesa temporaneamente** perché l'hosting Render non è raggiungibile: il blocco `schedule` è commentato nel file e il workflow resta avviabile a mano; per riattivarlo basta togliere il commento alle due righe `schedule`/`cron`. Usa la stessa variable `APP_URL` del cron e non richiede secret, registrazioni o API key: il servizio Render Free si spegne dopo 15 minuti senza richieste, quindi un ping ogni 5 minuti lo tiene su. Anche qui GitHub può ritardare la partenza e mette in pausa la pianificazione dopo 60 giorni senza attività nel repository; un commit che cambia il file la riattiva. Tenere il sito sempre sveglio consuma quasi tutte le 750 ore macchina mensili gratuite dello spazio di lavoro Render (condivise tra i servizi free).
- Il ciclo rimuove anche i file temporanei delle analisi import più vecchi di 7 giorni e i contatori di rate limiting scaduti da oltre un giorno.

## Telegram

- Token bot: @BotFather → `TELEGRAM_BOT_TOKEN`.
- Webhook: `POST https://api.telegram.org/bot<TOKEN>/setWebhook` con `secret_token` = `settings.system.telegram_webhook_secret` (fatto dall'app con «Attiva / verifica webhook Telegram»).
- Collegamento soci: Area soci → Preferenze → genera codice → inviare `/start CODICE` al bot.
- Canale: bot amministratore del canale, ID canale (es. `-100…`) in Impostazioni → Telegram.

## Webhook email (SendGrid/Brevo)

- Segreto: `settings/system.brevo_webhook_secret` (condiviso con `sendgrid_webhook_secret`), generato dal bootstrap.
- URL: `{APP_URL}/api/webhooks/brevo?token={brevo_webhook_secret}` (visibile in Impostazioni → Sistema). La stessa route accetta anche gli eventi SendGrid (`bounce`, `blocked`, `spamreport`, `unsubscribe`, … normalizzati).
- Eventi: rimbalzi duri, spam, bloccati ed email non valide disiscrivono dalla mailing list, disattivano il consenso marketing del socio e segnano le consegne come fallite; rimbalzi soft/deferrals annotano l'errore senza disiscrivere.
- Ogni evento è registrato nel registro attività con attore «Webhook email».

## Push web

- Chiavi VAPID generate dal bootstrap in `settings/system`; la chiave pubblica è passata a `PushSetup`, la privata resta nel server.
- I soci attivano il push da Area soci → Preferenze (serve HTTPS e, su iOS, PWA installata dalla schermata Home).
- Endpoint 404/410 vengono disattivati automaticamente.

## Allineamento servizi

Impostazioni → Sistema → **Allineamento servizi** (`#allineamento`) confronta i segreti/configurazione del sito con i servizi collegati (Firebase, cron, webhook Telegram, webhook email, chiavi VAPID) e permette di riallinearli senza passaggi manuali.

- «Verifica ora» (`/gestione/impostazioni?verifica=1`) interroga i servizi reali senza modificare nulla: `getWebhookInfo` per Telegram e l'elenco dei webhook per l'email.
- «Allinea tutti i servizi» (conferma `RIGENERA`) genera i segreti mancanti, prepara il cron, reimposta il webhook Telegram e crea/aggiorna il webhook email via API, conservando gli eventi già sottoscritti.
- All'avvio del server (`src/instrumentation.ts`) un riallineamento automatico in background aggiorna segreti mancanti e webhook, al massimo una volta ogni 6 ore (`settings/system.services_synced_at`).

## Rotazione dei segreti

Impostazioni → Sistema → **Segreti di sistema**. Per ogni segreto bisogna scrivere `RIGENERA` nel campo di conferma e premere «Rigenera»; l'operazione è irreversibile e viene registrata nel registro attività (`sistema.segreto-ruotato`).

| Segreto | Cosa cambia | Cosa si invalida |
| --- | --- | --- |
| `cron_secret` | Nuovo header `x-cron-secret` atteso da `/api/cron/run`; va aggiornato anche nel job di Cloud Scheduler. | Nulla di visibile: i link di disiscrizione già inviati restano validi (firma separata). |
| `telegram_webhook_secret` | Nuovo `secret_token` di `setWebhook`; se il token bot è presente l'app riconfigura il webhook. | Il vecchio webhook: finché non viene riconfigurato, Telegram riceve 401. Se `TELEGRAM_BOT_TOKEN` manca, va rifatto a mano. |
| `brevo_webhook_secret` | Nuovo token nel nuovo URL `/api/webhooks/brevo?token=…` (aggiorna anche `sendgrid_webhook_secret`). | Il vecchio URL: il servizio email riceve 401 finché non si aggiorna l'URL nel pannello. L'app lo fa da sola se la chiave API è valida, altrimenti va incollato a mano. |
| `vapid_*` | **Non rigenerabile da UI** (sola lettura). | Tutte le sottoscrizioni push: i soci dovrebbero riattivare il push. Si fa solo su un progetto nuovo. |
| `checkin_secret` | **Generato dal bootstrap** (nessun pulsante di rotazione). Firma il link personale del QR di check-in. | I QR personali già salvati o mostrati: nell'area soci il QR si rigenera da solo con la firma nuova. |

Dopo una rotazione: inviare un messaggio di prova al bot Telegram e controllare nel pannello email che l'URL del webhook sia quello nuovo.

## Pagamenti online (Stripe Checkout)

- **Chiavi**: solo variabili d'ambiente dell'hosting, mai nel repository: `STRIPE_SECRET_KEY` (Stripe → Developers → API keys, chiave segreta `sk_live_…` o di test `sk_test_…`) e `STRIPE_WEBHOOK_SECRET` (segreto di firma dell'endpoint webhook, `whsec_…`).
- **Webhook**: in Stripe → Developers → Webhooks aggiungere l'endpoint `{APP_URL}/api/webhooks/stripe` con gli eventi `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` e `checkout.session.expired`. La firma viene verificata lato server con `STRIPE_WEBHOOK_SECRET` (HMAC-SHA256, tolleranza 300 secondi); senza chiave il webhook risponde 503 con messaggio chiaro.
- **Abilitazione**: in Gestione → Impostazioni → Stripe si spunta «Abilita i pagamenti online con Stripe» (`settings/stripe.enabled`). La scheda mostra se `STRIPE_SECRET_KEY` e `STRIPE_WEBHOOK_SECRET` sono presenti e l'URL da incollare in Stripe; se manca una chiave i pagamenti online restano spenti e la pagina di pagamento lo dice chiaramente (in area soci con un avviso, in Impostazioni con il nome della variabile mancante).
- **Dove si paga**: dall'area soci (Tesseramento → «Paga online» sulla quota o sulla prossima rata; Vestiario → «Paga online» su un ordine non pagato) oppure da un link firmato `/pagamento?token=…` generato dalla scheda socio o dall'area soci (riquadro «Link di pagamento»). Il token contiene solo tipo e id del tesseramento o dell'ordine ed è firmato con un segreto derivato da `settings/system.checkin_secret`.
- **Flusso**: il server crea una sessione Stripe Checkout (modalità `payment`, EUR, importo letto dal tesseramento o dall'ordine, mai dal client) e reindirizza a Stripe. Il ritorno positivo o annullato passa da `/pagamento` con messaggio dedicato; pagamento annullato non addebita nulla.
- **Webhook idempotente**: alla conferma Stripe invia `checkout.session.completed` (o `async_payment_succeeded`). Il webhook registra il pagamento in `payments` con id deterministico `stripe_<sessionId>` (se esiste già risponde 200 senza duplicare), assegna il numero ricevuta nella stessa transazione, aggiorna il tesseramento (quota pagata, rata pagata o saldo) o l'ordine (`paymentStatus: "pagato"`) e scrive `pagamento.stripe` (più `pagamento.ricevuta-numero`) nel registro attività. Gli eventi `checkout.session.async_payment_failed` e `checkout.session.expired` vengono annotati nel registro attività senza modificare lo stato del dovuto.
- **Metodo e 730**: il pagamento ha `method: "stripe"`, mostrato come «Stripe» nelle ricevute e nei riepiloghi; è considerato tracciabile nella certificazione 730.
- **Prova**: con le chiavi di test di Stripe (`sk_test_…`, carte di prova 4242…) si può verificare tutto senza addebiti reali. Prima di attivare in produzione impostare le chiavi live e registrare l'URL pubblico del webhook in Stripe.

## Content-Security-Policy

- La CSP è generata a ogni richiesta in `src/proxy.ts`, con nonce; l'header si chiama `Content-Security-Policy-Report-Only` fino a quando `CSP_MODE` non vale `enforce`.
- Le violazioni in modalità `report-only` non bloccano nulla: il browser le invia a `POST /api/csp-report`, che le scrive in log (troncate, senza dati personali).
- Dopo la verifica in preview con zero violazioni reali, impostare `CSP_MODE=enforce` fra le variabili d'ambiente dell'hosting, ridistribuire e ripetere lo smoke test.

## MFA TOTP operatori

- Attivazione: l'operatore accede e apre Gestione → Sicurezza MFA. Serve l'email verificata (dalla stessa pagina si può inviare di nuovo il link di verifica); poi «Genera configurazione TOTP», inserisce il segreto nell'app di autenticazione (Google Authenticator, Authy, 1Password…) e conferma il primo codice a 6 cifre.
- I codici di recupero vengono mostrati una sola volta: vanno salvati subito. Si possono rigenerare dalla stessa pagina (i vecchi smettono di funzionare).
- Login: dopo email e password, se la MFA è attiva si apre `/mfa`; si inserisce il codice TOTP a 6 cifre oppure un codice di recupero monouso. Limite: 10 tentativi ogni 10 minuti.
- Disattivazione: dalla pagina Sicurezza MFA con conferma `DISATTIVA`. Ogni attivazione, disattivazione e rigenerazione è nel registro attività.
- Lo stato MFA è salvato in Firestore (`users/{uid}.mfa`).

## Sicurezza e privacy

- Certificati, documenti e file temporanei: chiavi private nel namespace `documents/`; download solo via `/api/documenti` con controllo proprietario/permesso e audit. Media: namespace `media/`, proxy pubblico limitato a immagini generate dal server.
- Consensi: `email_marketing` separato dalle email di servizio; iscrizione mailing pubblica con doppio opt-in.
- Diritti interessati: il socio scarica i propri dati da Area soci → Profilo (`/api/export/socio`) oppure la segreteria da Gestione → Scheda socio → «Esporta dati socio». L'anonimizzazione da Gestione → Scheda socio elimina file, certificati, documenti e account, azzera l'anagrafica, disiscrive la mailing list e conserva solo i movimenti contabili non identificativi; è irreversibile e richiede di digitare `ANONIMIZZA`.
- Rate limiting: login 10 tentativi/10 minuti per IP+email, verifica MFA 10/10 minuti, registrazione e recupero password 5/ora, contatti e mailing 5 per 30/60 minuti. Il contatore è condiviso nella collezione `rate_limits` di Firestore (se Firestore non risponde si usa un contatore in memoria per istanza); le righe scadute da oltre un giorno le rimuove il cron.

## Problemi comuni

| Sintomo | Causa probabile | Rimedio |
| --- | --- | --- |
| Login fallisce / backend non configurato | mancano le chiavi `NEXT_PUBLIC_FIREBASE_*` o `FIREBASE_ADMIN_*` | inserire le variabili d'ambiente e riavviare/ridistribuire |
| Login: «Accesso con email e password non abilitato» | provider email/password non attivo | Firebase Console → Authentication → Sign-in method → Email/Password |
| Email di verifica non arriva | chiave del provider email o mittente non verificati | configurare chiave e mittente, controllare lo spam |
| Le email non partono | chiave del provider email o mittente mancante | configurare chiave e mittente; inviare test da Comunicazioni |
| Collezioni Firestore «senza documenti» in verifica | credenziali Admin di un altro progetto, o Firestore non creato | controllare `FIREBASE_ADMIN_PROJECT_ID`; creare il database Firestore nella regione scelta |
| Regole Firestore non applicate | deploy delle regole non eseguito | `firebase deploy --only firestore:rules,firestore:indexes` o workflow GitHub |
| Push non disponibile su iPhone | sito aperto in Safari, non installato | Aggiungi alla schermata Home (iOS 16.4+) e riapri da lì |
| Consegne Telegram fallite | socio non collegato o token mancante | collegare Telegram da Preferenze; verificare token |
| Import: file non trovati | nomi file nello ZIP diversi dal foglio | usare gli stessi nomi (case-insensitive) |
| Import: «file dell'analisi non più disponibili» | file temporanei rimossi o lotto già confermato | ricaricare i file e rilanciare l'analisi |
| Webhook email 401 | token URL diverso da `settings.system.brevo_webhook_secret` | rigenerare/copiare l'URL da Impostazioni → Sistema |
| Pagamento online non disponibile | Stripe non abilitato in Impostazioni o manca `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | impostare le variabili nell'hosting e abilitare Stripe in Impostazioni → Stripe |
| Webhook Stripe 400 | firma non valida o `STRIPE_WEBHOOK_SECRET` diverso da quello dell'endpoint | copiare il signing secret dell'endpoint in `STRIPE_WEBHOOK_SECRET` e ridistribuire |
| Violazioni CSP in console o in `/api/csp-report` | risorsa non consentita dalla policy | leggere `violated-directive` e `blocked-uri`; usare le immagini del bucket media o spostare lo stile nel CSS. In emergenza si torna a `CSP_MODE=report-only` |
| Export dati 404 | account senza scheda socio collegata | usare l'export da Gestione → Scheda socio |
