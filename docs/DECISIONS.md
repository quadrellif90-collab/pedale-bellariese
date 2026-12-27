# Decisioni tecniche (ADR sintetici)

Documento riscritto il 2026-12-26 per descrivere l'architettura effettivamente in
uso. Le decisioni della fase Appwrite Cloud sono state sostituite dopo la
migrazione a Firebase + archivio compatibile S3; lo stato delle verifiche è in
`docs/STATUS.md` e il piano di collaudo in `docs/QA-PLAN.md`.

## 1. Firebase come backend applicativo e Supabase Storage come archivio S3

**Scelta**: Firebase Authentication, Cloud Firestore e Cloud Scheduler (regione
UE) per identità, dati e pianificazione; Supabase Storage (bucket privato,
protocollo S3) come archivio file compatibile S3. Il progetto Supabase non viene
usato per Postgres, Auth o Realtime.

**Perché**: il club aveva bisogno di un backend gestito con piano gratuito,
regole deny-by-default e sessione server-side; l'archivio file resta portabile
perché passa da un'interfaccia S3 generica (`src/lib/object-storage.ts`).

**Conseguenze**: il codice e la documentazione operativa usano Firebase Admin SDK
solo lato server; i file legacy su Firebase Storage non vengono migrati
automaticamente; cambiare provider S3 richiede solo le variabili `S3_*`.

## 2. Next.js server app con accesso ai dati solo lato server

**Scelta**: Next.js 16 (App Router) come server app Docker `standalone`; tutte le
letture e scritture Firestore passano dall'Admin SDK (`src/lib/firebase/firestore.ts`).
Il client Firebase serve solo per l'autenticazione e il service worker push.

**Perché**: protegge le chiavi Admin/S3/provider, centralizza RBAC e regole di
business, rende possibile audit e validazione server-side. `firestore.rules` nega
ogni accesso diretto dal client (deny-by-default).

**Conseguenze**: ogni pagina/azione di gestione chiama `requireStaffPage` /
`requirePermission`; ogni modifica a collezioni, campi o indici va documentata in
`docs/DATA_MODEL.md` e riflessa in `src/lib/firebase/indexes.ts` e
`firestore.indexes.json`.

## 3. Sessione cookie Firebase e ruoli applicativi

**Scelta**: login con email/password tramite Identity Toolkit REST dal server,
session cookie HttpOnly `fb_session` verificato con l'Admin SDK; ruoli e permessi
in `roles`, `role_permissions`, `user_roles`. Il primo amministratore si assegna
una sola volta all'email `BOOTSTRAP_ADMIN_EMAIL` alla registrazione.

**Perché**: mantiene il controllo server-side, evita di esporre token al client e
permette una matrice di permessi granulare modificabile dagli operatori. La
verifica dell'email non è bloccante per il primo accesso perché senza provider
email il link non arriverebbe.

**Conseguenze**: i default dei ruoli valgono solo quando non esiste una
configurazione personalizzata (bootstrap); una configurazione valida vuota
revoca i permessi; un errore di lettura di `role_permissions`/`roles` nega le
operazioni protette (fail-closed, `src/lib/role-permissions.ts`). I controlli
sono ripetuti in ogni pagina e azione.

## 4. MFA TOTP applicativa

**Scelta**: MFA TOTP con segreto e codici di recupero in `users/{uid}.mfa`,
flusso `/mfa` e gestione da Gestione → Sicurezza MFA; re-autenticazione per le
azioni sensibili.

**Perché**: Firebase Authentication non offre un secondo fattore TOTP completo
con codici di recupero gestibili dal club; la logica in `src/lib/mfa.ts` è
server-side e supporta più operatori.

**Conseguenze**: i segreti TOTP non escono dal server; i codici di recupero si
mostrano una sola volta e si possono rigenerare; ogni modifica è nel registro
attività.

## 5. Pagamenti manuali con transazioni e registro ricevute

**Scelta**: registro `payments` per incassi manuali (bonifico, POS, contanti,
assegno); nessun PSP attivo (Stripe è in roadmap). Il residuo è calcolato lato
server dai dati persistiti (`src/lib/payment-ledger.ts`); pagamento, stato della
posizione, contatore ricevute e registro univoco `receipt_numbers` vengono
scritti nella stessa transazione Firestore (`src/app/actions.ts`).

**Perché**: evita pagamenti oltre il dovuto, stati incoerenti e numeri ricevuta
duplicati anche con richieste concorrenti. La chiave `idempotencyKey`/`request_id`
previene le doppie registrazioni della stessa richiesta.

**Conseguenze**: una posizione già saldata o un importo superiore al residuo
vengono rifiutati; le rate hanno un piano dedicato (`memberships.installments`)
e una transazione separata; le ricevute già emesse non si rinumerano senza una
procedura esplicita; eventuali anomalie si verificano dal registro attività.

## 6. Comunicazioni con coda e provider email alternativi

**Scelta**: coda `messages`/`message_deliveries` processata da `processQueue`;
email tramite SendGrid, Brevo o Resend scelti dalle variabili d'ambiente;
Telegram Bot API e Web Push VAPID per gli altri canali.

**Perché**: offre un unico punto di audit e retry per tutti gli invii, consente
di cambiare provider email senza toccare le pagine e mantiene il marketing
separato dalle email di servizio.

**Conseguenze**: il marketing è solo email con consenso, link di disiscrizione
firmato e `List-Unsubscribe`; se manca la chiave o il mittente verificato le
consegne restano in coda o falliscono con errore leggibile; i webhook eventi
sono registrati nel registro attività.

## 7. Scheduler Cloud Scheduler con fallback GitHub Actions

**Scelta**: l'app crea/aggiorna il job Cloud Scheduler `pedale-cron` verso
`POST /api/cron/run` con header `x-cron-secret`; in alternativa GitHub Actions
esegue lo stesso ciclo (`cron.yml`) e tiene sveglio il servizio free con
`keepalive.yml` (`/api/ping` ogni 5 minuti).

**Perché**: Cloud Scheduler è gestito da Firebase ma richiede fatturazione GCP;
GitHub Actions è gratuito su repository pubblico e consente di operare senza
creare job manuali. La logica del ciclo resta nel server Next.js.

**Conseguenze**: lo schedule è configurabile con `CRON_SCHEDULE`; un ciclo
manuale resta possibile da Impostazioni → Sistema; il keepalive consuma ore
macchina del piano Render free.

## 8. Schema nel codice e bootstrap idempotente

**Scelta**: `src/lib/firebase/indexes.ts` come fonte di verità delle collezioni,
`firestore.indexes.json` per gli indici composti, bootstrap idempotente in
`src/lib/firebase/bootstrap.ts`; niente migrazioni SQL.

**Perché**: il progetto deve essere riproducibile senza terminale; il bootstrap
crea segreti, ruoli e permessi mancanti senza sovrascrivere le scelte del club.

**Conseguenze**: le modifiche distruttive richiedono backup e procedura
esplicita; ogni nuova collezione o campo va documentata in `docs/DATA_MODEL.md`.

## 9. Import con preset e anteprima «Solo analisi»

**Scelta**: import CSV/XLSX/ZIP con adapter puri in `src/lib/import-presets.ts`
per Golee, AssoFacile, TeamSystem e formato generico; analisi preventiva senza
scritture, conteggi di creati/aggiornati/saltati e avvisi, conferma dal lotto con
file temporanei in `documents/`.

**Perché**: i club esportano dati con nomi di colonna diversi; l'anteprima evita
import errati e i certificati importati restano `in_attesa` finché non verificati.

**Conseguenze**: i PDF non vengono analizzati nel contenuto; i file temporanei
dell'analisi scadono dopo 7 giorni se non confermati; le colonne non riconosciute
sono segnalate come avviso.

## 10. Rate limiting condiviso e GDPR

**Scelta**: contatori in `rate_limits` con transazione atomica e fallback in
memoria; export dati e anonimizzazione irreversibile da area soci/gestionale.

**Perché**: protegge login e moduli pubblici anche con più istanze; l'export e
l'anonimizzazione rispondono agli obblighi GDPR conservando solo i movimenti
contabili non identificativi.

**Conseguenze**: le chiavi sono salvate come hash; le righe scadute le pulisce il
cron; l'anonimizzazione elimina file e account e richiede conferma digitata.

## 11. CSP con nonce e sicurezza del browser

**Scelta**: CSP generata per richiesta in `src/proxy.ts` con nonce, due modalità
`CSP_MODE=report-only` (default) e `enforce`, collector `/api/csp-report`.

**Perché**: Next inietta script inline propri; il nonce permette `strict-dynamic`
senza `'unsafe-inline'` e il doppio stadio consente di raccogliere violazioni
prima di bloccare.

**Conseguenze**: richiede rendering dinamico (già attivo con
`export const dynamic = "force-dynamic"`); il passaggio a `enforce` va verificato
in QA/preview.

## 12. Backup e portabilità

**Scelta**: backup completo ZIP (dati NDJSON, file `media/` e `documents/`,
manifest con incluso/escluso) scaricabile da Impostazioni e pianificabile dal
cron in `backups/` (ultimi 7); ripristino guidato con anteprima. Tutto ciò che
dipende dall'infrastruttura è in variabili d'ambiente; hosting Docker portable.

**Perché**: evita lock-in e permette di ripristinare su una seconda installazione
isolata; i segreti sono oscurati nel backup e il ripristino lascia quelli
dell'ambiente corrente.

**Conseguenze**: gli account Firebase Auth non sono inclusi nel backup; il
ripristino su installazione separata è una verifica manuale da eseguire in QA
(`docs/QA-PLAN.md`); il backup non sostituisce un backup nativo del progetto.

## 13. Documentazione come parte del codice

**Scelta**: `docs/STATUS.md` registra attività completate e verifiche mancanti;
`docs/ROADMAP.md` elenca priorità e criteri di accettazione; `docs/OPERATIONS.md`
contiene solo procedure collegate a codice/configurazione; i collaudi manuali
stanno in `docs/QA-PLAN.md`.

**Perché**: separare ciò che è coperto da test da ciò che richiede credenziali o
ambiente QA evita dichiarazioni di completamento non supportate da prove.

**Conseguenze**: ogni consegna aggiorna STATUS e, se cambia lo schema,
DATA_MODEL; le verifiche non eseguite restano esplicitamente aperte.
