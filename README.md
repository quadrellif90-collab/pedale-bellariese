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

1. **Appwrite Cloud**: crea un progetto nella regione UE (es. Francoforte), poi crea una **API key** con gli scope per TablesDB/rows, Storage/bucket/files, Auth/users/sessions e Functions (per il cron). Annota Project ID e API key.
2. **Hosting del sito**: carica il codice su Appwrite Sites (build automatica) oppure esegui il `Dockerfile` su qualsiasi host con Docker. Imposta le variabili d'ambiente (mai nel repo):
   - `APPWRITE_PROJECT_ID`
   - `APPWRITE_API_KEY`
   - `APPWRITE_ENDPOINT` (opzionale, default `https://fra.cloud.appwrite.io/v1`)
   - `APP_URL` (URL pubblico del sito, es. `https://sito.example.it`)
   - `BOOTSTRAP_ADMIN_EMAIL` (la tua email: dopo registrazione e verifica diventi Amministratore)
   - `BREVO_API_KEY` (facoltativa finché non attivi le email)
   - `TELEGRAM_BOT_TOKEN` (facoltativa finché non attivi Telegram; `TELEGRAM_BOT_USERNAME` è un'opzione utile per il link diretto al bot)
   - `CRON_SCHEDULE` (opzionale; default `0 * * * *`, il minimo del piano Free)
3. **Web platform Appwrite**: in Auth → Platforms/Web aggiungi i domini del sito (dominio pubblico ed eventuali preview), altrimenti verifica email e recupero password non funzionano.
4. **Primo avvio**: apri il sito. Il bootstrap automatico crea database `pedale_bellariese`, 33 tabelle, il bucket `files` (documenti privati per file, immagini leggibili), ruoli, impostazioni e Function `tick` (cron secondo `CRON_SCHEDULE`, default ogni ora). Controlla l'esito in Gestione → **Messa in esercizio** (controlli guidati della Fase 0) o in Gestione → Impostazioni → Sistema.
5. **Primo amministratore**: vai su `/registrati` con l'email indicata in `BOOTSTRAP_ADMIN_EMAIL`, verifica l'email e accedi: il ruolo Amministratore viene assegnato automaticamente una sola volta (serve email verificata).
6. **Email**: crea un account Brevo, verifica il dominio o il mittente, inserisci `BREVO_API_KEY` e imposta mittente in Gestione → Impostazioni → Email. Le email di autenticazione usano il mittente Appwrite (il piano Free non offre SMTP personalizzato).
7. **Telegram** (opzionale): crea il bot con @BotFather, inserisci `TELEGRAM_BOT_TOKEN`, imposta il canale in Impostazioni → Telegram e premi «Attiva / verifica webhook Telegram». I soci collegano il proprio account da Area soci → Preferenze.
8. **Cron**: imposta `APP_URL` e premi «Distribuisci / aggiorna cron» in Impostazioni → Sistema. La Function chiama `/api/cron/run` con un segreto generato e conservato in Appwrite. Puoi sempre lanciare un ciclo a mano con «Esegui ciclo ora».
9. **Backup**: il piano Free non ha backup automatici. Salva periodicamente l'**export completo** da `/api/export/completo` (NDJSON, permesso `settings.manage`; segreti oscurati) e i file del bucket; procedura in `docs/MIGRATION.md`.
10. **Sicurezza operatori**: ogni operatore con email verificata attiva la MFA TOTP da Gestione → Sicurezza MFA e salva i codici di recupero mostrati una sola volta. Al login successivo serviranno password e codice a 6 cifre.

Il primo avvio dopo l'inserimento delle chiavi può richiedere qualche decina di secondi mentre vengono create le 33 tabelle: se la prima pagina non risponde subito, ricarica. Puoi sempre rilanciare il bootstrap da Impostazioni → Sistema.

Senza chiavi il sito pubblico funziona con i contenuti di default; area soci e gestione richiedono Appwrite configurato.

## Ruoli e permessi

Ruoli predefiniti (modificabili da Gestione → Utenti e ruoli): Amministratore (tutti i permessi), Segreteria, Responsabile vestiario, Responsabile eventi, Comunicazioni, Atleta. I ruoli personalizzati si creano dalla stessa pagina e i permessi si assegnano con matrice a checkbox. Il ruolo `admin` mantiene sempre tutti i permessi e l'ultimo amministratore non è rimovibile.

Gli atleti non hanno bisogno di ruoli gestionali: accedono ai propri dati tramite il collegamento `members.user_id` creato alla registrazione. Per diventare operatore, un amministratore crea l'account da Gestione → Utenti e ruoli.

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
