# Pedale Bellariese — sito e gestionale del club

Sito pubblico e suite gestionale per l'ASD Pedale Bellariese di Bellaria-Igea Marina: anagrafiche soci, certificati medici, tesseramenti, pagamenti manuali, vestiario, eventi, comunicazioni (email, Telegram, notifiche interne, push web), mailing list, importazione dati e documenti.

Repository: [quadrellif90-collab/pedale-bellariese](https://github.com/quadrellif90-collab/pedale-bellariese) (privata). Per chi continua il lavoro: [AGENTS.md](AGENTS.md) (regole e workflow GitHub), [docs/ROADMAP.md](docs/ROADMAP.md) (cosa fare e in che ordine), [docs/STATUS.md](docs/STATUS.md) (cosa è fatto e cosa manca). La CI in `.github/workflows/ci.yml` esegue typecheck, test e build a ogni push.

## Stack

- **Next.js 16** (App Router, TypeScript, Server Components, Server Actions) + **Tailwind CSS**; immagine Docker `standalone` eseguibile su qualsiasi host (Appwrite Sites, VPS, Fly.io...).
- **Appwrite Cloud** (regione UE, default Francoforte): TablesDB, Auth, Storage, Function schedulata; piano Free sufficiente (un bucket, cron orario).
- **Brevo** per le email transazionali e newsletter; **Telegram Bot API**; **Web Push VAPID** con PWA e service worker.
- **PWA** installabile (manifest + service worker), notifiche push su Android/desktop e su iPhone/iPad solo con sito aggiunto alla schermata Home (iOS 16.4+).

Nessun legame con un hosting: tutto si configura da variabili d'ambiente (vedi `.env.example` e `docs/MIGRATION.md`).

Tutto l'accesso ad Appwrite avviene dal server con API key: il browser non parla mai direttamente con il backend e non riceve chiavi.

## Avvio rapido (produzione gratuita)

1. **Firebase**: crea un progetto nella regione UE (consigliata `europe-west1`); attiva **Authentication** (email/password), **Firestore**, **Storage** e **Cloud Scheduler**. Poi in Impostazioni progetto → Account di servizio genera una chiave privata (serve al server).
2. **Hosting del sito**: esegui il `Dockerfile` su qualsiasi host con Docker. Imposta le variabili d'ambiente (mai nel repo):
   - `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`, `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID` (Impostazioni progetto → Generali)
   - `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY` (dal JSON della chiave di servizio)
   - `FIREBASE_STORAGE_BUCKET` (nome del bucket Storage)
   - `APP_URL` (URL pubblico del sito, es. `https://sito.example.it`)
   - `BOOTSTRAP_ADMIN_EMAIL` (la tua email: alla registrazione diventi Amministratore, una sola volta, con accesso automatico)
   - `SENDGRID_API_KEY`, `SENDGRID_FROM_EMAIL` (facoltative finché non attivi le email)
   - `TELEGRAM_BOT_TOKEN` (facoltativa finché non attivi Telegram; `TELEGRAM_BOT_USERNAME` è un'opzione utile per il link diretto al bot)
   - `CRON_SCHEDULE` (opzionale; default `*/10 * * * *`, ogni dieci minuti)
3. **Domini autorizzati**: in Firebase → Authentication → Authorized domains aggiungi i domini del sito (dominio pubblico ed eventuali preview), altrimenti verifica email e recupero password non funzionano.
4. **Primo avvio**: apri il sito. Al primo avvio l'app crea le 33 collezioni Firestore previste dallo schema, gli indici, i segreti interni in `settings/system` e le chiavi VAPID per il push. Controlla l'esito in Gestione → **Messa in esercizio** (controlli guidati della Fase 0) o in Gestione → Impostazioni → Sistema.
5. **Primo amministratore**: vai su `/registrati` con l'email indicata in `BOOTSTRAP_ADMIN_EMAIL`: il ruolo Amministratore viene assegnato una sola volta già alla registrazione e l'accesso è automatico (l'email di verifica non blocca più: senza SendGrid non arriverebbe).
6. **Regole di sicurezza e indici**: in Gestione → Impostazioni → Sistema premi «Distribuisci regole e indici»: invia `firestore.rules`, `storage.rules` e gli indici mancanti con le credenziali Admin. Al service account servono i ruoli **Firebase Rules Admin** e **Cloud Datastore Index Admin** (o **Firebase Admin**) in Google Cloud → IAM.
7. **Email**: crea un account SendGrid, verifica il mittente o il dominio, inserisci `SENDGRID_API_KEY` e `SENDGRID_FROM_EMAIL`, imposta il mittente in Gestione → Impostazioni → Email. Le email di verifica, reset password e invito operatore partono da SendGrid.
8. **Telegram** (opzionale): crea il bot con @BotFather, inserisci `TELEGRAM_BOT_TOKEN`, imposta il canale in Impostazioni → Telegram e premi «Attiva / verifica webhook Telegram». I soci collegano il proprio account da Area soci → Preferenze.
9. **Cron**: imposta `APP_URL` e premi «Distribuisci / aggiorna cron» in Impostazioni → Sistema. L'app crea il job `pedale-cron` su Cloud Scheduler verso `/api/cron/run`, con il segreto generato in `settings/system`. Puoi sempre lanciare un ciclo a mano con «Esegui ciclo ora».
10. **Backup**: il piano Free non ha backup automatici. Salva periodicamente l'**export completo** da `/api/export/completo` (NDJSON, permesso `settings.manage`; segreti oscurati) e i file del bucket; procedura in `docs/OPERATIONS.md`.
11. **Sicurezza operatori**: ogni operatore attiva la MFA TOTP da Gestione → Sicurezza MFA e salva i codici di recupero mostrati una sola volta (serve un'app di autenticazione; l'email verificata non è più richiesta). Al login successivo serviranno password e codice a 6 cifre.

Il primo avvio dopo l'inserimento delle chiavi può richiedere qualche decina di secondi mentre vengono create le collezioni e i segreti: se la prima pagina non risponde subito, ricarica. Puoi sempre rilanciare il bootstrap da Impostazioni → Sistema.

Senza chiavi il sito pubblico funziona con i contenuti di default; area soci e gestione richiedono Firebase configurato.

## Ruoli e permessi

Ruoli predefiniti (modificabili da Gestione → Utenti e ruoli): Amministratore (tutti i permessi), Segreteria, Responsabile vestiario, Responsabile eventi, Comunicazioni, Atleta. I ruoli personalizzati si creano dalla stessa pagina e i permessi si assegnano con matrice a checkbox. Il ruolo `admin` mantiene sempre tutti i permessi e l'ultimo amministratore non è rimovibile.

Gli atleti non hanno bisogno di ruoli gestionali: accedono ai propri dati tramite il collegamento `members.userId` creato alla registrazione. Per diventare operatore, un amministratore crea l'account da Gestione → Utenti e ruoli.

## Importazione dati

Gestione → Importa dati:

- File soci in **CSV o XLSX** (template scaricabile dalla pagina; massimo 500 righe per lotto).
- Archivio **ZIP** (o singolo PDF) con certificati e documenti, nominati come nelle colonne `certificato_file` e `documento_file`.
- Prima esecuzione in modalità **Solo analisi** (anteprima senza scritture): i file vengono conservati temporaneamente nel bucket privato dei documenti, così puoi confermare l'import dalla pagina del lotto senza ricaricarli; in alternativa ricarichi gli stessi file togliendo la spunta.
- Dopo la conferma (o l'analisi) i file temporanei vengono rimossi; i certificati importati restano **in attesa** di verifica e le date vengono prese dal foglio, non estratte automaticamente dai PDF.
- I file finiscono nel bucket documenti (privato per file); scaricamenti tracciati nel registro attività.

## Sviluppo locale

```bash
npm install
npm run dev
npm run typecheck
npm run test
npm run build
```

Variabili locali utili: vedi `.env.example`. In locale il bootstrap può essere lanciato semplicemente avviando l'app con le variabili Appwrite impostate.

## Struttura

- `src/app/(sito)` — sito pubblico.
- `src/app/(auth)` — login, registrazione, verifica email, recupero password.
- `src/app/area` — area soci.
- `src/app/gestione` — suite amministratori (soci, certificati, tesseramenti, vestiario, eventi, comunicazioni, mailing, contenuti, sponsor, messaggi dal sito, import, utenti, impostazioni, messa in esercizio, audit).
- `src/app/actions.ts` — tutte le Server Actions (pubbliche, socio, gestione).
- `src/app/api` — cron, webhook Telegram e Brevo, push, documenti, export dati socio, export completo database, conferma mailing, template import, health.
- `src/lib/deploy-config.ts` — configurazione portabile (cron, URL, bucket, ambiente).
- `src/lib/appwrite/schema.ts` — **schema canonico** del database.
- `src/lib/appwrite/bootstrap.ts` — creazione idempotente di tabelle/colonne/indici/bucket, Function cron e segreti interni.
- `src/lib` — auth, permessi, dominio, notifiche, promemoria, importazione, GDPR (`gdpr.ts`) e rate limiting (`rate-limit.ts`).
- `docs/` — architettura, modello dati, operazioni, decisioni, stato.
- `AGENTS.md` / `CLAUDE.md` — guida per agenti AI.

## Limiti noti di questa versione

- Pagamenti solo manuali (bonifico, contanti, POS), senza PSP online; gli incassi si registrano da tesseramenti, ordini vestiario e iscrizioni eventi.
- MFA TOTP disponibile per gli operatori da Gestione → Sicurezza MFA (richiede email verificata; Appwrite Auth supporta un solo autenticatore TOTP per account).
- Rate limiting applicativo in memoria per istanza (oltre ai limiti Appwrite); il webhook Brevo va configurato a mano in Brevo con l'URL mostrato in Impostazioni → Sistema.
- Interfaccia solo in italiano.
- Il push web su iPhone/iPad richiede l'aggiunta alla schermata Home.
- La funzione cron viene creata via Server SDK; se la distribuzione fallisce, lo stato è visibile in Impostazioni → Sistema e il ciclo si può lanciare a mano.
- Non sono presenti analytics o tracciamento di terze parti.
