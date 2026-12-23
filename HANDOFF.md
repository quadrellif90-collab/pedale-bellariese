# HANDOFF — Pedale Bellariese (ASD)

**Data:** 2026-12-23 (aggiornato all'unione su `main`)  
**Ramo di lavoro:** `main` su `github` (`quadrellif90-collab/pedale-bellariese`); la PR #9 è **unita** (merge `836f373`)  
**Sito online:** https://pedale-bellariese.onrender.com (Render Free, `render.yaml`, `branch: main`)  
**Backend:** Firebase (Auth con session cookie `fb_session`, Firestore, Cloud Scheduler) + archivio file su API S3 (Supabase Storage, progetto «pedale»); **Supabase collegato** per l'API dati (Postgres/Auth/Realtime/Edge Functions), non ancora usato per i dati del club  
**Comunicazioni:** SendGrid (email + event webhook), Telegram Bot API, Web Push VAPID

Fonti di verità: `AGENTS.md` (regole), `docs/STATUS.md` (stato e verifiche), `docs/DATA_MODEL.md` (schema), `docs/OPERATIONS.md` (operazioni del club), `docs/ROADMAP.md` (prossimi passi).

Questo file è il punto di ripresa per l'agente che lavora dal PC del club: dice cosa è fatto, cosa resta, come farlo e perché è stato pensato così.

---

## Che progetto è

Sito pubblico + gestionale per ASD Pedale Bellariese. Next.js 16 (App Router) come server app Docker. Migrazione da Appwrite **completata nel codice**: tutti i moduli leggono/scrivono Firestore con campi **camelCase** solo tramite l'Admin SDK (`src/lib/firebase/firestore.ts`); le security rules sono deny-by-default. I file stanno su un archivio compatibile S3 (Supabase Storage) gestito dal server (`src/lib/object-storage.ts`).

---

## 1. Ripartire in 2 minuti (sul PC)

```bash
git fetch github
git switch main                                  # la PR #9 è unita: si lavora su main
npm ci                                            # lockfile committata: npm ci, non npm install
npm run typecheck && npm run test && npm run build
```

- I check CI dell'ultimo commit di `main` (`52726fb`) sono verdi (3 check). Prima di una PR devono restare verdi.
- Il ramo storico `feat/regole-messa-in-esercizio` è unito e si può cancellare (`git branch -d feat/regole-messa-in-esercizio`); il suo remoto è fermo a `3f6ca16`.
- Poi, per il database Supabase: `npx supabase login` (apre il browser), `npx supabase link --project-ref qmfvmntrvnheknutvias` (chiede la password del database, la reimposta da https://supabase.com/dashboard/project/qmfvmntrvnheknutvias/database/settings se serve), `npx supabase db pull --dry-run` (solo lettura: mostra cosa c'è nel database).

---

## 2. Cosa è stato fatto (2026-12-22/23)

- **Collegamento Supabase «pedale»**: dipendenze `@supabase/supabase-js` 2.121.0, `@supabase/ssr` 0.12.7 e CLI `supabase` 3.7.0 in `package.json`. Moduli in `src/lib/supabase/`: `config.ts` (legge le variabili; default pubblici in `src/lib/project-defaults.ts`), `client.ts` (browser), `server.ts` (cookie di sessione), `admin.ts` (chiave secret, solo server). Rotta di verifica in sola lettura `/api/supabase/check` e ritorno del login Supabase Auth in `src/app/auth/callback/route.ts`. CSP: `connect-src` consente `https://*.supabase.co` e `wss://*.supabase.co`. Configurazione CLI in `supabase/config.toml` (bucket privato `pedale-bellariese-files`, Auth locale) e `supabase/seed.sql`. `.env.example` con i nomi; `.env.local` (ignorato da git) con URL e chiave pubblicabile, chiave secret vuota.
- **Preparazione per andare online**: `STORAGE_DEFAULTS` e i test puntano al progetto Supabase nuovo (`qmfvmntrvnheknutvias`, `eu-west-1`); `APP_URL` non è più cablato (si usa l'host della richiesta, `getBaseUrl`, anche per cron e webhook; `DEFAULT_APP_URL` è vuoto); regole Firestore e 16 indici composti verificati in Console.
- **Scansione completa del codice**: testi corrotti (mojibake) ripristinati in ~34 file; `/api/export/socio` ora trova la scheda per `userId` (prima 404 per tutti); export completo NDJSON oscura i segreti per regola (`*_secret`, `vapid_private_key`, `unsubscribe_legacy_secret`); rate limiting su Firestore con `set` in merge (prima `update` su riga inesistente → sempre ripiego in memoria); `DELETE /api/push/subscribe` scrive `lastSeenAt`; etichette Appwrite → Cloud Scheduler/SendGrid; rimossi scaffolding in `src/app/actions.ts` e il setter di cookie duplicato in `src/lib/auth.ts` (30 giorni > massimo 14 di Firebase); chiave Admin letta con messaggi di errore più chiari (senza stampare il valore).
- **Verificato in preview il 2026-12-22**: build e pubblicazione riuscite; pagine pubbliche, login, recupera-password, registrati si aprono; `/gestione` e `/area` rimandano a `/login`; `/api/health` → `backendConfigured: true`, `storageConfigured: true`; `/api/supabase/check` → `ok: true, reachable: true, tables: null, tablesNeedsSecretKey: true`; `/api/supabase/check?table=todos` → «Could not find the table 'public.todos' in the schema cache» (la chiave pubblicabile arriva a PostgREST, la tabella non esiste). Home 200 con i testi di riserva; al primo caricamento nel browser è comparso «This page couldn't load» (React #441) ed è tornato normale al ricaricamento.
- **Non verificato**: `npm run test` (nessuna shell in questo ambiente: lo esegue la CI); comandi CLI Supabase; prove runtime di upload/download; elenco tabelle del database (serve la chiave secret o `db pull`).

---

## 3. Cosa resta da fare, in ordine

### A. Sul PC: verificare e allineare

1. `git fetch github`, `git switch main`, `npm ci`, `npm run typecheck && npm run test && npm run build`.
2. Guardare i check CI dell'ultimo commit di `main` su GitHub; se Actions non parte per fatturazione (repository privata), eseguire in locale gli stessi comandi e sistemare il piano in GitHub → Settings → Billing (vedi `AGENTS.md`).

### B. Supabase: chiudere il collegamento dati (in attesa dell'ok del club per ogni scrittura)

1. `npx supabase login` → `npx supabase link --project-ref qmfvmntrvnheknutvias`.
2. `npx supabase db pull --dry-run`: dice se il database ha tabelle. **Riportare l'esito.**
3. Se il database è vuoto: creare la migrazione `todos` con la CLI:
   - `npx supabase migration new todos` (crea il file in `supabase/migrations/`)
   - scrivere nel file:

     ```sql
     create table if not exists public.todos (
       id bigint generated by default as identity primary key,
       title text not null,
       created_at timestamptz not null default now()
     );
     alter table public.todos enable row level security;
     create policy "Lettura pubblica dei todos" on public.todos for select using (true);
     insert into public.todos (title) values ('Prima prova del collegamento');
     ```

   - `npx supabase db push --dry-run` (mostra cosa cambia; **aspettare l'ok del club**) e poi `npx supabase db push --yes --remote`.
   - Leggere la riga dall'app: `/api/supabase/check?table=todos&limit=3`; poi chiedere al club se tenere o togliere la tabella (per toglierla: nuova migrazione con `drop table public.todos`).
4. Se il database ha già tabelle: leggere qualche riga da una tabella con `/api/supabase/check?table=<nome>&limit=3` senza cambiare nulla.
5. Facoltativo: con la chiave secret (`SUPABASE_SECRET_KEY`) registrata nelle schede protette dell'hosting, `/api/supabase/check` elenca anche le tabelle (la radice `/rest/v1/` vuole la chiave secret: con la pubblicabile dà 401 «Secret API key required»). Con la CLI: `npx supabase projects api-keys --remote=qmfvmntrvnheknutvias`.
6. Facoltativo: `npx supabase config push --yes` invia `supabase/config.toml` (Auth, bucket); **è una modifica al progetto ospitato: prima dirlo al club in parole semplici e aspettare l'ok**. Per le Edge Functions: `npx supabase functions new <nome>` e `npx supabase functions deploy <nome>` (la CLI crea la cartella `supabase/functions/<nome>`).
7. Il login del sito resta Firebase. Se si decide di usare Supabase Auth, seguire la guida Next.js di `@supabase/ssr` e la rotta già pronta `src/app/auth/callback/route.ts`.

### C. Archivio file S3 (bloccante per upload e documenti)

1. Storage → S3 del progetto `pedale`: **New access key**; copiare Key ID e Secret **direttamente nelle schede protette** dell'hosting: `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`. (Endpoint, regione `eu-west-1` e bucket `pedale-bellariese-files` sono già default in `src/lib/project-defaults.ts`; le vecchie schede credenziali contengono i valori del progetto precedente.)
2. Pubblicare (Run) e verificare: Messa in esercizio → «Esegui verifica» (HeadBucket), upload immagine da gestione contenuti, upload/download di un certificato dall'area socio, rifiuto di un accesso non autorizzato, log audit.
3. Non distribuire regole Firebase Storage e non migrare automaticamente i file legacy (non passano dal proxy).

### D. Mettere il sito online

**Fatto il 2026-12-22**: il sito è online su https://pedale-bellariese.onrender.com (Render Free, Docker, Francoforte, `branch: main`, healthcheck `/api/health`). `APP_URL` è impostata in Render e il dominio è tra i Domini autorizzati Firebase. Verificato dal vivo: `/api/health` con `backendConfigured: true`, `storageConfigured: true`, `components.firestore: "ok"`, `components.storage: "ok"`; home 200 con «1 Soci attivi».

Resta da fare:

1. **Login con l'account vero**: `quadrellif90@gmail.com` esiste già in Firebase Auth (**non ripetere la registrazione**). Se la password non si ricorda, «Password dimenticata» richiede SendGrid (punto 2); altrimenti si reimposta dalla Console Firebase.
2. `SENDGRID_API_KEY` nelle variabili di Render: senza, inviti, ricevute, promemoria e link di verifica restano in coda. Poi mittente in Impostazioni → Email e test da Comunicazioni.
3. Prove runtime: upload immagine da Contenuti, upload/download di un certificato dall'area socio, rifiuto di un accesso non autorizzato, riga nel registro attività, `DELETE /api/push/subscribe`.
4. Cron: Impostazioni → Sistema → «Distribuisci / aggiorna cron», poi «Esegui ciclo ora» e controllo delle consegne.
5. Messa in esercizio → «Esegui verifica»; import dati reali; backup `/api/export/completo` + oggetti del bucket; `CSP_MODE=enforce` solo dopo zero violazioni.
6. **Dominio proprietario** (facoltativo): `pedalebellariese.it` non risolve; servono acquisto, DNS verso Render e aggiunta del dominio ai Domini autorizzati Firebase.
7. Non toccare il vecchio progetto Supabase `yfevncleekmwuxxfvjja`: resta intatto con i suoi dati/backup (`fuel-backups`).

### E. Passata UI/UX (fatta il 2026-12-22, unita su `main` con la PR #10)

Elenco originale dei difetti, applicato per intero il 2026-12-22 (vedi `docs/STATUS.md`). Resa visiva da ricontrollare sul sito live: https://pedale-bellariese.onrender.com.

Elenco dei difetti trovati (file: punti da correggere), conservato per storia:

1. **Navigazione del sito illeggibile su desktop**: `src/components/site/SiteChrome.tsx` usa `nav-link` dentro un header `bg-nero/95`, ma `src/app/globals.css` dà `text-nero/80` e `hover:text-nero` (§ `.nav-link`): testo scuro su sfondo scuro. Correzione: in `globals.css`, `.nav-link` con `text-paper/70` e `hover:text-paper`.
2. **Navigazione del gestionale illeggibile**: `src/app/gestione/layout.tsx` usa `aside-link` dentro `bg-nero`, ma `.aside-link` è `text-nero/70` con `hover:bg-nero/5`. Correzione: `text-paper/70`, `hover:bg-paper/10 hover:text-paper`; la voce attiva resta `bg-cyano text-nero`.
3. **Logo capovolto in 4 punti** (`BrandMark` ha `light` = testo scuro per fondo chiaro, ma è usato al contrario): `src/app/gestione/layout.tsx` (aside scuro con `light`, header mobile chiaro senza), `src/app/area/layout.tsx` (header scuro con `light`), `src/app/(auth)/layout.tsx` (aside scuro con `light`, header mobile chiaro senza). Inoltre `src/app/(sito)/page.tsx`, `src/app/not-found.tsx`, `src/components/site/SiteChrome.tsx` (testata e footer) usano `light={false}` su fondo scuro. Correzione consigliata: rinominare la prop in `onDark` (`BrandMark({ onDark = false })`, `textColor = onDark ? "text-bianco" : "text-nero"`) e passarla a tutti i 9 punti (`<BrandMark onDark />` su fondi scuri, `<BrandMark />` su fondi chiari).
4. **Errori e pericoli non distinguibili dai successi**: in `src/app/globals.css` `.notice-error` e `.tone-danger` usano lo stesso turchese di `.notice-ok`; `.btn-danger` e `.form-error` sono identici ai pulsanti normali. In un gestionale un errore sembra un successo e «Elimina» un pulsante normale. Correzione: aggiungere un colore rosso (es. `danger: "#c0392b"` in `tailwind.config.ts` e `--rosso` in `:root`), poi `.notice-error` = `border-danger/30 bg-danger/10 text-danger`, `.tone-danger` = `bg-danger/10 text-danger`, `.btn-danger` = `border-danger/30 bg-danger/5 text-danger hover:bg-danger hover:text-bianco`, `.form-error` = `text-danger`.
5. **Nessuna voce attiva nella navigazione**: `globals.css` definisce `.aside-link-active`, `.tab-link-active` ma nessuno le applica; `SiteChrome.tsx`, `src/app/area/layout.tsx`, `src/app/gestione/layout.tsx` non dicono dove ci si trova. Correzione: creare un componente client `NavLink` (usa `usePathname`, aggiunge `aria-current="page"`; `exact` per `/area` e `/gestione`, prefisso per gli altri) e usarlo nelle tre navigazioni, con CSS `[aria-current="page"]` per `.nav-link`, `.aside-link`, `.tab-link` (e `::after` a piena larghezza per `.nav-link`). Il client non deve importare `@/lib/utils` (contiene `node:crypto`): usare una piccola funzione locale per unire le classi.
6. **Menu mobile del sito non si chiude**: in `SiteChrome.tsx` il menu è un `<details>`: non si chiude dopo un tocco su una voce, non si chiude con Esc, non ha `aria-expanded`. Correzione: componente client con stato (chiude al cambio di percorso, con Esc e tocco fuori, `aria-expanded` e `aria-controls`).
7. **Avvisi non letti dagli screen reader**: `Notice` in `src/components/ui.tsx` non ha `role` né icona di stato. Correzione: `role="alert"` per gli errori, `role="status"` per gli altri, icona `alert` per warn/error, `check` per ok, `bell` per info (attenzione al layout: l'unico `Notice` con `className` flex è in `src/app/area/layout.tsx`, da avvolgere in un `div` interno).
8. **Spazi doppi dopo gli accenti** (residuo della correzione mojibake, 32 punti in 18 file): `già  `, `verrà  `, `attività  `… (es. `src/app/area/layout.tsx`, `src/lib/defaults.ts`, `src/app/(auth)/registrati/page.tsx`, `src/app/(sito)/contatti/page.tsx`, `src/app/gestione/importa/page.tsx`, `src/app/gestione/utenti/page.tsx`, `src/app/gestione/audit/page.tsx`, `src/app/area/vestiario/page.tsx`, `src/app/area/comunicazioni/page.tsx`, `src/app/gestione/comunicazioni/page.tsx`, `src/app/gestione/contenuti/[tipo]/[id]/page.tsx`, `src/app/gestione/impostazioni/page.tsx`, `src/app/area/page.tsx`, `src/app/area/certificati/page.tsx`, `src/app/(sito)/diventa-socio/page.tsx`, `src/proxy.ts`, `src/lib/brevo.ts`, `src/lib/webhook-sync.ts`). Nota: in alcuni punti lo spazio può essere unificatore (U+00A0), non normale: verificare con un editor che mostri i caratteri invisibili.
9. **Etichetta con spazio finale**: `src/app/gestione/layout.tsx` ha «Registro attività » con lo spazio in fondo.
10. **Colore del tema sbagliato**: `src/app/layout.tsx` ha `themeColor: "#111a22"` mentre la marca è `#001319`.
11. **Disegni di riserva con vecchia palette**: `src/components/site/Cards.tsx` usa `#f3eee4`, `#19364a` ed `#e2402c` (rosso) nel tracciato SVG; la palette attuale è nero `#001319`, cyano `#1DBECF`, paper `#f7f7f7`.
12. **Contrasti bassi nel sito**: rivedere i testi `text-nero/50-60` su `bg-nero` (footer, header) e i testi `text-paper/40` su sfondo scuro (sotto la soglia WCAG AA per testi piccoli).
13. **Mancano i salti al contenuto**: aggiungere un link «Salta al contenuto» (`sr-only` + `focus:not-sr-only`) e `id="contenuto"` su `<main>` in `src/app/(sito)/layout.tsx`, `src/app/area/layout.tsx`, `src/app/gestione/layout.tsx`.
14. **Misure di tocco piccole**: `.btn-sm` (`py-2`) e `.tab-link` (`py-2`) sono sotto i 44 px consigliati; portare a `py-2.5` / `min-h-[36px]` (o 44 px).
15. **Aggiungere collegamenti ai tipi di evento**: in `src/app/area/page.tsx` il badge usa `{e.type || "evento"}` invece di `EventTypeBadge` (etichette leggibili come in `Cards.tsx`).
16. **Stato del pulsante push non annunciato**: in `src/components/client/PushSetup.tsx` il messaggio sotto i pulsanti non ha `role="status"`/`aria-live="polite"`.

Come procedere: un ramo `feat/...` per la passata UI (o più rami: leggibilità/contrasto, navigazione attiva, accessibilità), modifiche piccole, pubblicare la preview e riportarne l'esito nella PR; aggiornare `docs/STATUS.md`. Non mescolare questa passata con la milestone Firestore/S3 se non serve.

### F. Roadmap: voci ancora aperte (dettagli in `docs/ROADMAP.md`)

- Esportare soci, quote e ordini in CSV/XLSX (pulsanti nelle liste del gestionale).
- Check-in agli eventi con QR (QR personale del socio e pagina operatore).
- Pubblicare calendario ICS e feed RSS (`/eventi.ics`, `/news/rss.xml`, `sitemap.xml`, `robots.txt`).
- Gestire consegne e ritiri del vestiario (stati, ritiro, scarico giacenze).
- Inserire immagini nelle comunicazioni (allegati nel composer, anteprima email, ridimensionamento).
- Milestone in corso «Regole Firestore e messa in esercizio»: resta in corso finché S3, prove runtime e pubblicazione live non sono completi.

---

## 4. Come è stato pensato (scelte e perché)

- **Perché i default pubblici in codice**: in questo hosting le schede chiavi non sono state compilate; i valori pubblici (config web Firebase, endpoint/regione/bucket S3, URL e chiave pubblicabile Supabase, email del primo admin) stanno in `src/lib/project-defaults.ts` e restano sovrascrivibili da variabile d'ambiente. Serve a far funzionare il sito anche senza configurazione, senza mettere segreti nel repository. I segreti (chiave Admin, chiavi S3, chiave secret Supabase, SendGrid) arrivano solo dalle schede protette.
- **Perché Supabase Storage per i file**: Cloudflare R2 richiede carta di pagamento; Supabase Storage ha piano gratuito senza carta, progetto in UE (`eu-west-1`) e API compatibile S3. Lo stesso progetto `pedale` è stato poi scelto per l'API dati, così bucket, Postgres, Auth e Realtime stanno nello stesso posto. La chiave S3 di Supabase è di progetto e bypassa le RLS: vive solo sul server.
- **Perché due client Supabase (pubblicabile e secret)**: la chiave pubblicabile è fatta per il browser e le RLS decidono cosa si vede; la chiave secret bypassa le RLS e va solo nel server (`admin.ts`). `server.ts` usa la chiave pubblicabile con i cookie di sessione, così le query fatte per l'utente rispettano le stesse regole del browser.
- **Perché il login resta Firebase**: il sito e il gestionale usano da tempo Firebase Auth (cookie `fb_session`, permessi, MFA, primo admin da `BOOTSTRAP_ADMIN_EMAIL`). Passare a Supabase Auth è un cambiamento grosso: prima si collega l'API dati e si prova; il ritorno del login Supabase (`/auth/callback`) e i client sono pronti.
- **Perché `/api/supabase/check` è in sola lettura**: per verificare il collegamento senza rischi; la radice `/rest/v1/` accetta solo la chiave secret (401 con la pubblicabile), quindi l'elenco tabelle compare solo con `SUPABASE_SECRET_KEY`; con la pubblicabile si leggono le rotte delle tabelle (es. `?table=todos`).
- **Perché CSP**: `connect-src` deve lasciare il browser parlare con `*.supabase.co` (REST) e `wss://*.supabase.co` (Realtime); oggi è in `report-only`, si passa a `enforce` solo dopo zero violazioni reali.
- **Perché la passata UI/UX parte dai colori di navigazione**: i due difetti più visibili (testo scuro su fondo scuro in testata sito e barra gestionale) nascono da classi CSS scritte per un fondo chiaro e usate su fondo scuro; correggerli richiede poche righe e cambia subito la leggibilità. Lo stato attivo della voce (con `aria-current`) e la chiusura del menu mobile sono i passi successivi; gli errori in rosso servono per non confondere errore e successo nel gestionale.

---

## 5. Trappole e attenzioni

- Remote Git: si chiama `github` (non `origin`). Comandi: `git fetch github`, `git push github`. Le PR si aprono verso `main`, non si pubblica direttamente su `main`.
- Ci sono due branch omonimi: `feat/regole-messa-in-esercizio` locale e `github/feat/regole-messa-in-esercizio` remoto. Non usare `git push origin`.
- GitHub Actions su repository privata consuma minuti a pagamento: se il job non parte per fatturazione, eseguire i controlli in locale.
- `.env.local` è ignorato da git **e** dall'immagine Docker (`.dockerignore` esclude `.env.*` tranne `.env.example`): su Render le variabili arrivano solo dalla dashboard del servizio; i default pubblici in codice coprono URL e chiave pubblicabile Supabase.
- Non scrivere segreti in chat, in file o nei commit; il file `.env.local` resta locale.
- Non modificare il vecchio progetto Supabase `yfevncleekmwuxxfvjja` prima di aver verificato i suoi dati e backup.
- Non distribuire regole Firebase Storage; i file Firebase Storage legacy non sono migrati.
- Lo spazio unificatore (U+00A0) in alcuni testi non si vede: se si fa pulizia, controllare con un editor che mostri i caratteri invisibili e non introdurre `già  ` con doppio spazio.
- Il nome host della vecchia preview contiene un doppio trattino (`...-gest-tw36--preview...`) e Firebase non lo accetta come Authorized domain: **l'hosting è Render** (https://pedale-bellariese.onrender.com), la preview FreeMilk non si usa più. Il piano Free di Render spegne il servizio con l'inattività: la prima richiesta dopo una pausa può richiedere ~50 s e va distinta da un errore.
- `npm run test` qui non è mai stato eseguito: lo esegue la CI; non dichiarare verifiche non eseguite.

---

## 6. Accesso amministratore

L'account `quadrellif90@gmail.com` esiste già in Firebase Auth e risulta un socio attivo sul sito. Prova il login su https://pedale-bellariese.onrender.com/login con questo account; **non ripetere la registrazione**. Se il login riesce e l'MFA è attiva, la challenge compare su `/mfa`.

---

## 7. Stato Git e pull request

- **`main` è la linea di lavoro**; la PR #9 è unita (merge `836f373`, 2026-12-22) insieme alla passata UI/UX e all'hosting Render. Il remoto `github` è allineato e la CI è verde sull'ultimo commit (`52726fb`).
- Da allora sono entrate le wave 0/1/2 (sicurezza, UX, lockfile/npm ci, SEO, condivisione, PWA, magic byte, MFA con re-autenticazione) e gli upgrade TypeScript 7, Firebase 13, firebase-tools 16, postcss, actions checkout/setup-node 7.
- **Unite il 2026-12-23**: PR #29 «Tailwind 4 con config legacy» (merge `9e0b5d2`; Dependabot #21 chiusa come superata) e PR #42 «Cron oraria al minuto 17» (merge `59ef6dc`). In `main` restano da fare solo firebase-admin e vitest (W2-1).
- Il vecchio ramo `feat/regole-messa-in-esercizio` è unito: si può cancellare.

---

## 8. Comandi utili

```bash
npm ci
npm run typecheck
npm run test
npm run build

npx supabase login
npx supabase link --project-ref qmfvmntrvnheknutvias
npx supabase db pull --dry-run
npx supabase migration new <nome>
npx supabase db push --dry-run
npx supabase db push --yes --remote

npx firebase-tools deploy --only firestore:rules,firestore:indexes   # di norma non serve: si fa dall'app
curl "https://pedale-bellariese.onrender.com/api/health"
```

Non dichiarare di aver eseguito comandi non eseguiti: segnalare sempre cosa non è stato verificato.

---

## 9. File chiave per orientarsi

| Area | File |
|------|------|
| Schema canonico | `src/lib/firebase/indexes.ts`, `firestore.indexes.json`, `firestore.rules` |
| Accesso dati | `src/lib/firebase/firestore.ts`, `src/lib/firebase/admin.ts` |
| Auth e permessi | `src/lib/firebase/auth.ts`, `src/lib/mfa.ts`, `src/lib/permissions.ts` |
| Cron e promemoria | `src/lib/firebase/scheduler.ts`, `src/lib/reminders.ts`, `src/app/api/cron/run/route.ts` |
| File (archivio S3) | `src/lib/object-storage.ts`, `src/lib/storage-config.ts`, `src/lib/storage.ts`, `src/app/api/media/route.ts`, `src/app/api/documenti/route.ts` |
| Supabase (API dati) | `src/lib/supabase/config.ts`, `client.ts`, `server.ts`, `admin.ts`, `src/app/api/supabase/check/route.ts`, `src/app/auth/callback/route.ts`, `supabase/config.toml` |
| Notifiche | `src/lib/notifications.ts`, `src/lib/sendgrid.ts`, `src/app/api/webhooks/brevo/route.ts` |
| Import | `src/lib/import.ts`, `src/lib/import-parse.ts` |
| Messa in esercizio | `src/lib/setup-check.ts`, `src/app/gestione/messa-in-esercizio/page.tsx` |
| Server Actions | `src/app/actions.ts` |
| Documentazione | `docs/STATUS.md`, `docs/DATA_MODEL.md`, `docs/OPERATIONS.md`, `docs/ROADMAP.md`, `AGENTS.md` |

---

## 10. Unioni fatte

- PR #4 «Regole e bootstrap» (`0dcdbf8`), PR #5 «Cron e promemoria» (`64be3dc`), PR #6 «Certificati e documenti» (`34571fd`), PR #7 «Webhook, Telegram, push e import soci» (`412363a`) sono tutte su `main` (2026-12-19), CI verde, rami rimossi. PR #8 «Coerenza camelCase» è su `main` (2026-12-20).
- **PR #9** «Regole Firestore distribuite dall'app e messa in esercizio verificabile» — **unita su `main` il 2026-12-22** (merge `836f373`), insieme a PR #10 (UI/UX) e PR #11 (hosting Render).
- Poi, tutte su `main` con CI verde: #13 SEO e condivisione, #14 favicon dietro proxy, #15 Wave 0 sicurezza, #16 Wave 0 ops (lockfile, `npm ci`, Dependabot), #17/#19/#20/#22/#23 upgrade Dependabot, #24 Wave 1 UX, #25 Wave 1 resto, #26 health reale, #27 Wave 2/3, #28 Dockerfile con `npm ci`, #12 deploy Render allineato a `main`.
- **Unite il 2026-12-23**: #29 Tailwind 4 (merge `9e0b5d2`), #42 cron oraria (merge `59ef6dc`); Dependabot #21 chiusa come superata.
