# Operazioni

## Checklist di messa online

Guida interattiva: Gestione → **Messa in esercizio** (`/gestione/messa-in-esercizio`). Mostra ogni controllo della Fase 0 con stato «Pronto», «Da controllare» o «Da fare»; con «Esegui verifica» legge Appwrite (tabelle, bucket, amministratori, soci), la Function cron e Telegram senza modificare dati.

1. **Appwrite Cloud** (regione UE, default Francoforte): progetto creato; API key con scope TablesDB/rows, Storage/buckets/files, Auth/users/sessions, Functions; domini del sito aggiunti come Web platform.
2. **Piano Appwrite Start** consigliato prima di dati reali (backup giornalieri, nessuna pausa, SMTP personalizzato, più bucket).
3. **Chiavi FreeMilk** inserite: `APPWRITE_PROJECT_ID`, `APPWRITE_API_KEY`, `APPWRITE_ENDPOINT` (se non fra), `APP_URL`, `BOOTSTRAP_ADMIN_EMAIL`, `BREVO_API_KEY`, `TELEGRAM_BOT_TOKEN` (e `TELEGRAM_BOT_USERNAME` se vuoi il link diretto al bot).
4. **Primo Run**: controllare Gestione → Impostazioni → Sistema (bootstrap, Function cron, chiavi VAPID, webhook).
5. **Primo admin**: registrarsi con l'email di bootstrap, verificare l'email, accedere. Se l'email di verifica non arriva: controllare Web platform/domini in Appwrite e spam; in alternativa verificare manualmente l'utente dalla Console Appwrite.
6. **Email**: verificare mittente/dominio su Brevo e impostare mittente in Impostazioni → Email; inviare un test da Comunicazioni.
7. **Telegram**: impostare canale, premere «Attiva / verifica webhook Telegram», controllare che il bot sia amministratore del canale.
8. **Cron**: premere «Distribuisci / aggiorna cron»; dopo qualche minuto premere «Aggiorna stato Function» (stato Appwrite: waiting, processing, building, ready, active, failed). In assenza di Function, usare «Esegui ciclo ora».
9. **Contenuti**: completare pagine e impostazioni sito; pubblicare le prime news/eventi.
10. **Import**: caricare il template, compilare, analizzare, correggere, importare. Verificare i certificati in attesa e approvarli.
11. **Backup**: attivare il backup giornaliero su Appwrite (piano Start) e salvare periodicamente un export dei dati (vedi sotto).

## Backup e ripristino

- Backup database: Appwrite Console → Databases → database `pedale_bellariese` → Backups (piano Start+); ripristino su un nuovo database dalla Console.
- File: bucket `documents` e `media` da Appwrite Console/Storage.
- Export rapido: i dati sono interrogabili con gli SDK/Console Appwrite; per un export completo si può aggiungere un job dedicato (non incluso).
- Evitare modifiche distruttive allo schema (rimozione colonne/tabelle) senza backup e script di migrazione.

## Comunicazioni e code

- Coda: `message_deliveries` con stato `in_coda`. Un ciclo cron processa fino a 60 consegne; errori dopo 3 tentativi → `fallita`.
- Se Brevo non è configurato o il mittente manca, le consegne email falliscono e compaiono in Comunicazioni → «Consegne da controllare».
- Limite Brevo free: 300 email/giorno; il cron non supera il limite perché ogni ciclo processa al massimo 60 consegne e le fallite non vengono ritentate all'infinito. Per volumi maggiori passare a un piano Brevo superiore.
- Marketing: solo email, solo consensi, link di disiscrizione e header `List-Unsubscribe`.

## Cron e Function Appwrite

- Function `tick` (runtime Node 22) con schedule `*/10 * * * *`; chiama `POST {APP_URL}/api/cron/run` con header `x-cron-secret`.
- Variabili della Function: `APP_URL`, `CRON_SECRET`. Il segreto è in `settings/system.cron_secret`.
- Rilancio manuale: Impostazioni → Sistema → «Esegui ciclo ora»; distribuzione: «Distribuisci / aggiorna cron»; stato reale del deployment: «Aggiorna stato Function» (salvato in `settings/system.tick_function_status`).
- Se `APP_URL` cambia, aggiornare la chiave e ridistribuire la Function.
- Il ciclo rimuove anche i file temporanei delle analisi import più vecchi di 7 giorni e svuota il manifest `files` del lotto.

## Telegram

- Token bot: @BotFather → `TELEGRAM_BOT_TOKEN`.
- Webhook: `POST https://api.telegram.org/bot<TOKEN>/setWebhook` con `secret_token` = `settings.system.telegram_webhook_secret` (fatto dall'app con «Attiva / verifica webhook Telegram»).
- Collegamento soci: Area soci → Preferenze → genera codice → inviare `/start CODICE` al bot.
- Canale: bot amministratore del canale, ID canale (es. `-100…`) in Impostazioni → Telegram.

## Webhook Brevo

- Segreto: `settings.system.brevo_webhook_secret`, generato dal bootstrap.
- URL da incollare in Brevo → Transactional → Impostazioni → Webhook: `{APP_URL}/api/webhooks/brevo?token={brevo_webhook_secret}` (visibile in Impostazioni → Sistema).
- Eventi gestiti: `hard_bounce`, `blocked`, `spam`, `invalid_email`, `unsubscribed` disiscrivono l'email dalla mailing list, disattivano il consenso marketing del socio e segnano le consegne come fallite; `soft_bounce`/`deferred` annotano l'errore senza disiscrivere.
- Ogni evento è registrato nel registro attività con attore «Brevo».

## Push web

- Chiavi VAPID generate dal bootstrap in `settings/system`; la chiave pubblica è passata a `PushSetup`, la privata resta nel server.
- I soci attivano il push da Area soci → Preferenze (serve HTTPS e, su iOS, PWA installata dalla schermata Home).
- Endpoint 404/410 vengono disattivati automaticamente.

## MFA TOTP operatori

- Attivazione: l'operatore accede e apre Gestione → Sicurezza MFA. Serve l'email verificata (dalla stessa pagina si può inviare di nuovo il link di verifica); poi «Genera configurazione TOTP», inserisce il segreto nell'app di autenticazione (Google Authenticator, Authy, 1Password…) e conferma il primo codice a 6 cifre.
- I codici di recupero vengono mostrati una sola volta: vanno salvati subito. Si possono rigenerare dalla stessa pagina (i vecchi smettono di funzionare).
- Login: dopo email e password, se la MFA è attiva si apre `/mfa`; si inserisce il codice TOTP a 6 cifre oppure un codice di recupero monouso. Limite: 10 tentativi ogni 10 minuti.
- Disattivazione: dalla pagina Sicurezza MFA con conferma `DISATTIVA`; rimuove l'autenticatore TOTP. Ogni attivazione, disattivazione e rigenerazione è nel registro attività.
- Nota: l'email verificata è il primo fattore richiesto da Appwrite; senza email verificata la MFA non si attiva.

## Sicurezza e privacy

- Certificati e documenti: bucket privato, download solo via `/api/documenti` con controllo proprietario/permesso e audit.
- Consensi: `email_marketing` separato dalle email di servizio; iscrizione mailing pubblica con doppio opt-in.
- Diritti interessati: il socio scarica i propri dati da Area soci → Profilo (`/api/export/socio`) oppure la segreteria da Gestione → Scheda socio → «Esporta dati socio». L'anonimizzazione da Gestione → Scheda socio elimina file, certificati, documenti e account, azzera l'anagrafica, disiscrive la mailing list e conserva solo i movimenti contabili non identificativi; è irreversibile e richiede di digitare `ANONIMIZZA`.
- Rate limiting: login 10 tentativi/10 minuti per IP+email, verifica MFA 10/10 minuti, registrazione e recupero password 5/ora, contatti e mailing 5 per 30/60 minuti. Il contatore è condiviso tra istanze nella tabella `rate_limits` (incremento atomico, chiave salvata come hash); se Appwrite non risponde si usa un contatore in memoria per istanza. Le righe scadute da oltre un giorno le rimuove il cron.
- MFA TOTP applicativa attiva per gli operatori (vedi sezione sopra); Appwrite Auth gestisce authenticator, challenge e codici di recupero.

## Problemi comuni

| Sintomo | Causa probabile | Rimedio |
| --- | --- | --- |
| Login Fallisce / backend non configurato | mancano `APPWRITE_PROJECT_ID` o `APPWRITE_API_KEY` | inserire le chiavi e riavviare/Run |
| Email di verifica non arriva | dominio non tra le Web platform Appwrite o email non configurata | aggiungere il dominio, controllare spam, verificare l'utente in Console |
| Le email non partono | `BREVO_API_KEY` o mittente mancante/non verificato | configurare chiave e mittente; inviare test |
| Cron non parte | `APP_URL` mancante o Function non distribuita | impostare APP_URL, premere «Distribuisci / aggiorna cron», controllare lo stato |
| Push non disponibile su iPhone | sito aperto in Safari, non installato | Aggiungi alla schermata Home (iOS 16.4+) e riapri da lì |
| Consegne Telegram fallite | socio non collegato o token mancante | collegare Telegram da Preferenze; verificare token |
| Import: file non trovati | nomi file nello ZIP diversi dal foglio | usare gli stessi nomi (case-insensitive) |
| Import: «file dell'analisi non più disponibili» | file temporanei rimossi o lotto già confermato | ricaricare i file e rilanciare l'analisi |
| Import: file `.xls` non conservati per la conferma | il bucket documenti consente `xlsx`/`csv`, non `xls` | usare XLSX o CSV, oppure ricaricare i file in conferma |
| Webhook Brevo 401 | token URL diverso da `settings.system.brevo_webhook_secret` | rigenerare/copiare l'URL da Impostazioni → Sistema |
| Export dati 404 | account senza scheda socio collegata | usare l'export da Gestione → Scheda socio |
