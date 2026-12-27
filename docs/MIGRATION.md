# Migrazione e portabilità

> **Documento storico (fase Appwrite → Firebase).** Le variabili `APPWRITE_*` e
> le procedure Appwrite qui sotto descrivono la migrazione completata nel 2026 e
> non l'architettura corrente: oggi l'app usa Firebase Authentication/Firestore,
> un archivio compatibile S3 (Supabase Storage) e hosting Docker. Per lo stato
> attuale vedi `docs/ARCHITECTURE.md`, `docs/OPERATIONS.md` e `docs/STATUS.md`.

Il progetto non dipende da un hosting specifico. L'unico legame con l'infrastruttura è
**Appwrite** (database, auth, storage, functions), raggiunto solo dal server con API key.
Sito e gestionale possono girare su qualunque host che esegua un container Docker/Node.

## Cosa è configurabile (e quindi spostabile)

| Elemento | Variabile | Default | Note |
| --- | --- | --- | --- |
| Endpoint Appwrite | `APPWRITE_ENDPOINT` | `https://fra.cloud.appwrite.io/v1` | Anche self-hosted (`https://api.example.com/v1`) |
| Progetto Appwrite | `APPWRITE_PROJECT_ID` | — | Obbligatoria |
| API key | `APPWRITE_API_KEY` | — | Segreto; scope TablesDB, Storage, Auth, Functions |
| Database | `APPWRITE_DATABASE_ID` | `pedale_bellariese` | Il bootstrap crea tabelle e indici |
| Bucket documenti | `APPWRITE_BUCKET_DOCUMENTS` | `files` | Su piano Free è l'unico bucket |
| Bucket media | `APPWRITE_BUCKET_MEDIA` | `files` | Uguale ai documenti = modalità «unico» |
| Function cron | `APPWRITE_TICK_FUNCTION_ID` | `tick` | Nome della Function schedulata |
| URL pubblico | `APP_URL` | — | Webhook, cron e link nelle email |
| Cron | `CRON_SCHEDULE` | `0 * * * *` | Piano Free: minimo 60 minuti |
| Ambiente | `DEPLOY_TARGET` | `appwrite-sites` | Solo etichetta informativa |
| Server | `PORT`, `HOSTNAME` | `8080`, `0.0.0.0` | Lette dall'immagine Docker |

Le variabili sono lette a runtime (non a compile time) tranne `NEXT_PUBLIC_APP_NAME`:
si possono cambiare senza ricostruire l'immagine, quando l'hosting lo consente.

## Spostare il sito (frontend + server Next.js)

1. Costruisci l'immagine dal `Dockerfile` (build `standalone`, utente non-root, healthcheck `/api/health`).
2. Imposta le variabili d'ambiente sul nuovo host (vedi `.env.example`).
3. Avvia il container: espone `PORT` (default 8080). La prima richiesta lancia il bootstrap
   su Appwrite (tabelle, bucket, ruoli, Function cron).
4. Imposta `APP_URL` al nuovo dominio e verifica in Gestione → Messa in esercizio.
5. Aggiungi il nuovo dominio fra le **Web platform** di Appwrite (Auth), altrimenti verifica
   email e recupero password non funzionano.

Non serve riscrivere codice: nessun path contiene il nome dell'hosting.

## Spostare il backend (Appwrite)

### Stesso progetto, altro hosting
Non serve fare nulla lato dati: cambia solo dove gira il server Next.js.

### Nuovo progetto Appwrite o self-hosted
1. Crea il progetto e una API key con gli scope necessari.
2. Imposta `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID`, `APPWRITE_API_KEY` (e, se vuoi,
   `APPWRITE_DATABASE_ID`, `APPWRITE_TICK_FUNCTION_ID`).
3. Avvia l'app: il bootstrap ricrea schema, bucket, ruoli e Function cron da zero.
4. **Migra i dati** con l'export completo (vedi sotto) o ripristinando un backup Appwrite.

Il bucket legacy `documents`/`media` resta leggibile come fallback: i file caricati con la
vecchia configurazione si scaricano ancora dopo l'unificazione.

## Export completo del database

`GET /api/export/completo` (richiede il permesso `settings.manage`) scarica **tutto** il
database in **NDJSON**: una riga JSON per record, preceduta da una riga `meta` e chiusa da
una riga `end` con i conteggi.

```
{"type":"meta","database_id":"pedale_bellariese","exported_at":"…","tables":[…],"counts":{}}
{"type":"row","table":"members","data":{…}}
{"type":"row","table":"memberships","data":{…}}
…
{"type":"end","exported_at":"…","counts":{"members":123,…}}
```

- I segreti di sistema (`cron_secret`, `unsubscribe_secret`, `telegram_webhook_secret`,
  `brevo_webhook_secret`, `vapid_private_key`) sono **oscurati** nell'export.
- Le righe in errore producono una riga `{"type":"error",…}` senza interrompere l'export.
- Va conservato come backup periodico: il piano Free non offre backup automatici.

## Backup e ripristino (piano Free)

Il piano Appwrite Free **non** include backup automatici né esportazione dalla Console.
Le strade gratuite:

1. **Export completo** da `/api/export/completo` (database) — da salvare altrove.
2. **File**: dal pannello Appwrite → Storage → bucket `files`, scaricare i file dei soci
   (certificati, documenti, immagini) oppure usare gli script con `node-appwrite`.
3. Conservare l'export e i file in un posto separato (es. disco locale cifrato o un cloud
   personale), con una data nel nome.

Il ripristino avviene ricreando il progetto con il bootstrap e reimportando le righe
(le API `createRow` accettano l'id), oppure su un piano superiore con i backup nativi.

## Limiti del piano Free da tenere presenti

- **Un solo bucket**: documenti e immagini convivono in `files` (permessi per singolo file).
- **Cron minimo 60 minuti**: `CRON_SCHEDULE=0 * * * *`. Su piani superiori `*/10 * * * *`.
- **Pausa dopo una settimana di inattività**: il progetto va «svegliato» con un accesso
  periodico al sito o all'API; il cron orario aiuta finché il progetto resta attivo, ma non
  basta da solo contro la pausa: serve almeno una visita al mese, oppure un piano superiore.
- **Niente SMTP personalizzato**: le email di autenticazione usano il mittente Appwrite;
  le email di servizio/marketing passano da Brevo.
- **2 GB storage, 500K letture/mese, 250K scritture/mese**: sufficienti per un club; il
  rate limit applicativo e la coda riducono le scritture inutili.
