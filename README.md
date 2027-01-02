# Pedale Bellariese — sito e gestionale del club

Sito pubblico e suite gestionale per l'ASD Pedale Bellariese di Bellaria-Igea Marina: anagrafiche soci, certificati medici, tesseramenti, pagamenti manuali, vestiario, eventi, comunicazioni (email, Telegram, notifiche interne, push web), mailing list, importazione dati e documenti.

Repository GitHub: `quadrellif90-collab/pedale-bellariese` (privata). Per chi continua il lavoro: [AGENTS.md](AGENTS.md) (regole e workflow GitHub), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (servizi e flussi reali), [docs/ROADMAP.md](docs/ROADMAP.md) (cosa fare e in che ordine), [docs/STATUS.md](docs/STATUS.md) (cosa è fatto, cosa manca e verifiche manuali aperte). La CI in `.github/workflows/ci.yml` esegue typecheck, test e build a ogni push.

## Stack

- **Next.js 16** (App Router, TypeScript, Server Components, Server Actions) + **Tailwind CSS**; immagine Docker `standalone` eseguibile su un host compatibile (servizio web configurato in `render.yaml`).
- **Supabase** per Authentication (sessione server-side con cookie `fb_session`) e **Cloud database Supabase** (accesso solo Admin SDK, regole deny-by-default); **Cloud Scheduler** via API per il cron, con **GitHub Actions** (`cron.yml`, `keepalive.yml`) come alternativa gratuita attiva.
- **Archivio file su API S3** (Supabase Storage, bucket privato in regione UE): solo i media generati dal server sono esposti dal proxy same-origin `/api/media`, mentre documenti e certificati restano privati su `/api/documenti`; Supabase Storage non è usato.
- **Email** SendGrid, con Brevo e Resend come provider alternativi; **Telegram Bot API** (opzionale) e **Web Push VAPID** con PWA e service worker.
- **Pagamenti**: incassi manuali atomici con ricevute numerate e protette da vincolo di unicità; **Stripe Checkout** opzionale quando configurato.
- **Backup** integrato: ZIP completo di dati database Supabase e file del bucket, pianificabile dal cron e ripristinabile dalla procedura guidata.
- **PWA** installabile (manifest + service worker), notifiche push su Android/desktop e su iPhone/iPad solo con sito aggiunto alla schermata Home (iOS 16.4+).

La configurazione dell'app è in variabili d'ambiente (vedi `.env.example` e `docs/OPERATIONS.md`).

L'accesso a Supabase e all'archivio file avviene dal server: il browser non riceve credenziali. I documenti si scaricano solo da `/api/documenti` dopo il controllo di permessi/proprietario e la registrazione dell'audit.

## Avvio rapido (produzione gratuita)

1. **Supabase**: crea un progetto in regione UE; attiva **Authentication** (email/password) e **database Supabase**. Non serve Supabase Storage. Poi in Impostazioni progetto → Account di servizio genera una chiave privata (serve al server).
2. **Archivio file (API S3)**: il provider consigliato è **Supabase Storage** (piano gratuito 1 GB, nessuna carta, progetto in regione UE, per esempio `eu-central-1`): crea un bucket **privato** e una coppia di chiavi in Storage → S3. Cloudflare R2 funziona con gli stessi nomi di variabile ma richiede l'attivazione con carta.
3. **Hosting del sito**: esegui il `Dockerfile` su un host compatibile. Imposta le variabili d'ambiente che non hanno già un valore predefinito nel codice (mai nel repo):
   - `APP_URL` (URL pubblico del sito, es. `https://sito.example.it`)
   - `SUPABASE_SECRET_KEY` (dal JSON della chiave di servizio; in alternativa incolla l'intero JSON. `SUPABASE_URL` e `SUPABASE_URL` hanno già i default in `src/lib/project-defaults.ts`)
   - `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (archivio compatibile S3; endpoint, regione e bucket hanno già i default in `src/lib/project-defaults.ts`)
   - `BOOTSTRAP_ADMIN_EMAIL` (serve alla prima registrazione dell'amministratore, una sola volta)
   - `SENDGRID_API_KEY` (oppure `BREVO_API_KEY` o `RESEND_API_KEY`; facoltative finché non attivi le email; il mittente ha già un default, sovrascrivibile con `SENDGRID_FROM_EMAIL`/`RESEND_FROM_EMAIL`)
   - `TELEGRAM_BOT_TOKEN` (facoltativa; `TELEGRAM_BOT_USERNAME` è un'opzione utile per il link diretto al bot)
   - `STRIPE_SECRET_KEY` e `STRIPE_WEBHOOK_SECRET` (facoltative, solo se attivi i pagamenti online)
   - `CRON_SCHEDULE` (opzionale; default `0 * * * *`, ogni ora)
   - Le chiavi web Supabase (`NEXT_PUBLIC_SUPABASE_*`) hanno già i valori pubblici in `src/lib/project-defaults.ts`; le chiavi VAPID sono generate al primo avvio in `settings/system`.
4. **Domini autorizzati**: in Supabase → Authentication → Authorized domains aggiungi i domini del sito (dominio pubblico ed eventuali preview), altrimenti verifica email e recupero password non funzionano.
5. **Primo avvio**: apri il sito. Al primo avvio con credenziali Admin valide l'app genera i segreti interni in `settings/system` e i ruoli predefiniti; le 46 collezioni database Supabase previste dallo schema si popolano con i dati del club e gli indici si distribuiscono da Impostazioni → Sistema. Controlla l'esito in Gestione → **Messa in esercizio** o in Gestione → Impostazioni → Sistema.
6. **Primo amministratore**: vai su `/registrati` con l'email indicata in `BOOTSTRAP_ADMIN_EMAIL`: il ruolo Amministratore viene assegnato una sola volta già alla registrazione e l'accesso è automatico.
7. **Regole e indici database Supabase**: in Gestione → Impostazioni → Sistema premi «Distribuisci regole e indici»: invia `supabase/migrations (RLS)` e gli indici mancanti con le credenziali Admin. Al service account servono i ruoli **Supabase Rules Admin** e **Cloud Datastore Index Admin** (o **Supabase Admin**) in Google Cloud → IAM. L'archivio file non usa regole Supabase Storage.
8. **Email**: crea un account SendGrid, Brevo o Resend, verifica il mittente o il dominio, inserisci la chiave e imposta il mittente in Gestione → Impostazioni → Email.
9. **Telegram** (opzionale): crea il bot con @BotFather, inserisci `TELEGRAM_BOT_TOKEN`, imposta il canale in Impostazioni → Telegram e premi «Attiva / verifica webhook Telegram».
10. **Cron**: imposta `APP_URL` e premi «Distribuisci / aggiorna cron» in Impostazioni → Sistema per creare il job `pedale-cron` su Cloud Scheduler (richiede fatturazione Google Cloud); in alternativa usa il workflow GitHub Actions `.github/workflows/cron.yml` con secret `CRON_SECRET` e variable `APP_URL`.
11. **Backup**: in Gestione → Impostazioni → Backup scarica lo ZIP completo (dati NDJSON, file `media/`/`documents/` e manifest), attiva la pianificazione dal cron (gli ultimi 7 archivi restano in `backups/`) o ripristina da ZIP con la procedura guidata; procedura in `docs/OPERATIONS.md`.
12. **Sicurezza operatori**: ogni operatore attiva la MFA TOTP da Gestione → Sicurezza MFA e salva i codici di recupero mostrati una sola volta. Al login successivo serviranno password e codice a 6 cifre.

Il primo avvio dopo l'inserimento delle chiavi può richiedere qualche decina di secondi mentre vengono generati i segreti interni e i ruoli predefiniti: se la prima pagina non risponde subito, ricarica. Puoi sempre rilanciare il bootstrap da Impostazioni → Sistema.

Senza chiavi il sito pubblico funziona con i contenuti di default; area soci e gestione richiedono Supabase configurato.

## Ruoli e permessi

Ruoli predefiniti (modificabili da Gestione → Utenti e ruoli): Amministratore (tutti i permessi), Segreteria, Responsabile vestiario, Responsabile eventi, Comunicazioni, Atleta. I ruoli personalizzati si creano dalla stessa pagina e i permessi si assegnano con matrice a checkbox. Il ruolo `admin` mantiene sempre tutti i permessi e l'ultimo amministratore non è rimovibile.

Gli atleti non hanno bisogno di ruoli gestionali: accedono ai propri dati tramite il collegamento `members.userId` creato alla registrazione. Per diventare operatore, un amministratore crea l'account da Gestione → Utenti e ruoli.

## Importazione dati

Gestione → Importa dati:

- File soci in **CSV o XLSX** (template scaricabile dalla pagina; massimo 500 righe per lotto).
- Archivio **ZIP** (o singolo PDF) con certificati e documenti, nominati come nelle colonne `certificato_file` e `documento_file`.
- Prima esecuzione in modalità **Solo analisi** (anteprima senza scritture): i file vengono conservati temporaneamente nel namespace privato `documents/` dell'archivio, così puoi confermare l'import dalla pagina del lotto senza ricaricarli; in alternativa ricarichi gli stessi file togliendo la spunta.
- Dopo la conferma (o la scadenza della pulizia) i file temporanei vengono rimossi; i certificati importati restano **in attesa** di verifica e le date vengono prese dal foglio.
- Certificati e documenti finiscono nel namespace privato `documents/` e si scaricano solo tramite `/api/documenti`, con controlli e audit.

## Sviluppo locale

```bash
npm install
npm run dev
npm run typecheck
npm run test
npm run build
```

Variabili locali utili: vedi `.env.example`. In locale il bootstrap può essere lanciato avviando l'app con le variabili Supabase e, per i file, le credenziali `S3_*` impostate.

## Struttura

- `src/app/(sito)` — sito pubblico.
- `src/app/(auth)` — login, registrazione, verifica email, recupero password.
- `src/app/area` — area soci.
- `src/app/gestione` — suite amministratori (soci, certificati, tesseramenti, vestiario, eventi, comunicazioni, mailing, contenuti, sponsor, messaggi dal sito, import, utenti, impostazioni, messa in esercizio, audit).
- `src/app/actions.ts` — tutte le Server Actions (pubbliche, socio, gestione).
- `src/app/api` — health, ping, sessione, cron, webhook Telegram/Brevo/Stripe, push, documenti, media, backup e ripristino, export dati socio/elenchi/completo, conferma mailing, template import, diagnostica Supabase.
- `src/lib/deploy-config.ts` — configurazione Supabase/Cloud Scheduler e URL.
- `src/lib/data/collections.ts`, `supabase/migrations (indici)`, `supabase/migrations (RLS)` — schema, indici e regole database Supabase.
- `src/lib/object-storage.ts` — archivio file compatibile S3 e namespace media/documenti/backup.
- `src/lib` — auth, permessi, dominio, pagamenti, notifiche, promemoria, backup, importazione, GDPR (`gdpr.ts`) e rate limiting (`rate-limit.ts`).
- `docs/` — architettura, modello dati, operazioni, decisioni, stato, roadmap.
- `AGENTS.md` / `CLAUDE.md` — guida per agenti AI.

## Limiti noti di questa versione

- Pagamenti manuali (bonifico, contanti, POS) completi; Stripe Checkout è implementato ma opzionale e richiede chiavi e webhook configurati.
- MFA TOTP disponibile per gli operatori da Gestione → Sicurezza MFA; l'email verificata non è richiesta.
- Rate limiting condiviso tramite database Supabase; il webhook email va configurato in SendGrid con l'URL mostrato in Impostazioni → Sistema (oppure via API con «Allinea tutti i servizi»).
- Interfaccia solo in italiano.
- Il push web su iPhone/iPad richiede l'aggiunta alla schermata Home.
- Il job Cloud Scheduler viene creato via API e richiede fatturazione Google Cloud; in alternativa il cron gratuito è in GitHub Actions.
- Non sono presenti analytics o tracciamento di terze parti; Sentry e uptime esterno non sono configurati.
