# Roadmap

## Chiusura passo-passo DB vuoto 2027-01-02 (gate Filippo)
- [x] **0 DB vuoto/backup**: database azzerato da Filippo; sito verificato empty-state demo `DEMO_EMPTY=1` 70/70 pagine 200; backup/restore reale resta step 9.
- [x] **1 Architettura MyACSI/RBAC/anno/stati**: scope `myacsi.manage` solo admin/segreteria, anno globale `?anno=`, KPI/blocchi tessera-certificato-CF-consenso-categoria, guide squadre/tesserati/eventi/download/privacy. MyACSI mai modificato automaticamente.
- [x] **2 Bootstrap/settings/ruoli**: seed solo collezioni vuote settings pubblici/stagione, ruoli/permessi, sponsor, catalogo; admin da BOOTSTRAP_ADMIN_EMAIL registrazione Filippo.
- [x] **3 Documenti/import-export**: checklist 9 documenti versionati, upload/download autorizzati audit, import anteprima duplicati/conflitti/categorie/campi mancanti, approvazione prima scrittura.
- [x] **4 Soci/tessere/certificati**: validazioni/blocchi rinnovo-evento, CF univoco anteprima, categoria età warning, certificato scaduto/mancante blocco.
- [x] **5 Catalogo/ordini**: catalogo bootstrap 34 capi/varianti/foto, filtri/ordinamento/popup, ordini vuoti empty-state.
- [x] **6 Eventi/comunicazioni/notifiche**: empty-state, avvisi pubblicazione approvati, email/Telegram/push esistenti, blocco iscrizione regole MyACSI.
- [x] **7 QA ruoli/browser/mobile**: test RBAC ogni ruolo + crawl demo vuota; Filippo ha detto «Passa step 7» il 2027-01-02.
- [x] **8 Caricamento dati corretti**: restore guidato completato e verificato live 2027-01-02 (799 documenti/16 collezioni: 120 soci, 107 tesseramenti, 93 certificati, 11/11 documenti, catalogo 34 capi foto/popup; messa in esercizio 14 pronti/1 da controllare/1 da fare cron). Nessun invito, MyACSI non modificato. Backup pre-reset e file Step 8 non cancellare finché Filippo approva.
- [x] **8b Correzione ordini foglio originale**: foglio originale sola lettura verificato coerente e produzione corretta/verificata 2027-01-02: **78 ordini, 279 righe, 312 pezzi, totale 13.965 euro**, health ok. Quote associative 0; variazioni +5 euro non incluse finché Filippo non decide diversamente. Voce totale chiusa.
- [x] **8c Flusso ordini completo**: ordine principale socio bozza/inviato modificabile fino a chiusura con precompilazione, variazioni per taglia, totale live, storico versioni/audit; staff `clothing.manage` corregge/annulla con motivo anche socio non attivo, chi manca/anteprima; documenti autoaggiornanti riepilogo/distributore/soci XLSX/CSV/PDF, snapshot privati versionati, invio email staff con allegati reali/anteprima/conferma/audit; conferme personali in-app/email/Telegram collegato/push attiva con stato e retry, staff aggregata. Nessun invio a soci reali nei test.
- [x] **8d Fix correzione righe/conferma staff**: precompilazione ordini storici senza `campaignItemId`, totale live/diff/conferma obbligatoria, blocco azzeramento senza motivo+conferma, righe non agganciabili protette; staff `clothing.manage` invia conferma al socio con anteprima destinatario/canali reali, audit/retry, senza modificare ordine. Nessun invio a soci reali nei test.
- [x] **8e Snapshot solo Excel/PDF**: snapshot documenti vestiario senza CSV in generazione, interfaccia e download; CSV solo export gestionale separato.
- [x] **8f Ordine vestiario compatto dropdown**: schede capo con foto sempre visibile, ricerca/categoria/solo selezionati, accordion uno alla volta, dropdown taglia/variante, quantità/variazione, aggiungi/modifica/rimuovi righe e riepilogo sticky; applicato area socio, inserimento staff e correzione staff preservando precompilazione/diff/anti-azzeramento.
- [x] **8g Impaginazione documenti ordini**: PDF A4 landscape con sezioni a pagina nuova, header ripetuti, wrap completo senza slice e ordini soci in dettaglio leggibile per articolo/tipo/taglia/variazione/note/totali (matrice 34+ colonne solo Excel); Excel altezze righe/header dinamiche, matrice compatta con legenda variazioni, stampa multipagina leggibile con titoli riga/colonna ripetuti, area stampa, filtri senza totale, freeze/formule/euro. Email resta solo Excel+PDF completi.
- [x] **8h Social follow**: pulsanti ufficiali Facebook gruppo/Instagram header/menu mobile/home/contatti/footer; area socio Preferenze/onboarding con conferma manuale, profilo facoltativo validato, privato default/consenso staff, modifica/scollega; niente password/scraping/OAuth finto.
- [x] **8i Social gallery soci + sponsor in circolo**: Area soci → Social e foto con contenuti Instagram/Facebook approvati/moderati, click-to-load privacy, embed ufficiali per post pubblici e link per gruppo Facebook (Meta non offre embed gruppi); API Meta opzionale server-only con env dedicate e wizard staff, fallback curato senza scraping/password/token esposti. Sito pubblico solo Follow/login. Sponsor carousel rotazione lenta/pausa/reduced-motion home, footer, eventi e area social, tutti 19 sponsor.
- [~] **9 Inviti/MFA/backup restore**: inviti multi-ruolo/override + wizard onboarding pubblicati PR #255; collegamento sicuro scheda esistente/email diversa/registrazione libera con approvazione admin PR #261; coda approvazioni unificata nell’elenco Soci sotto, senza sezione alta duplicata; invio reale solo Filippo quando tutto pronto, MFA Filippo password+QR. Lane cron/backup/restore pubblicata PR #253 (niente verde falso, VAPID/limiti ZIP, restore isolato locale sintetico verificato). QA ruoli demo 2027-01-02 (`docs/QA_RUOLI.md`). Fix browser Step 9: segreti mascherati, cron GitHub onesto, MyACSI anno attivo/statistiche anno, label Brevo. Resta: workflow+secret/variable GitHub via browser/Filippo, backup giornaliero attivo, run schedulato verde, checklist «da controllare», mobile reale, QA-BR due installazioni.


## Lane 4 gap gratuiti 2027-01-02 (pubblicata PR #250)
- [x] **Anteprima «cosa vede questo ruolo»** in Utenti e ruoli: spunte permessi con anteprima live prima del salvataggio (sezioni visibili/nascoste, fail-closed senza `admin.access`, avvisi permessi sensibili/incoerenti, nota multi-ruolo che somma). Menu gestione e anteprima condividono `src/lib/admin-nav.ts`; logica pura `src/lib/role-preview.ts` con test. Preset Tesoreria aggiunto 2027-01-02 con `finance.manage`; restano incaricato MyACSI dedicato opzionale e controllo browser per ruolo.
- [x] **`loadOrError`** (`src/lib/load-or-error.ts`): niente liste vuote silenziose quando una lettura fallisce; adottato in Utenti, Soci, Registro attività e Check-in (prima `catch(() => [])`). Adozione nelle altre pagine resta lavoro meccanico.
- [x] **Paginazione mirata** Soci e Registro attività (50/pagina, `?pagina=`, filtri preservati, link accessibili): rimosso il taglio silenzioso a 300 righe. Query mirate/push-down filtri e paginazione delle altre liste restano.
- [x] **Comandi Telegram in sola lettura** `/aiuto` `/uscite` (solo eventi pubblicati) `/scadenze` e `/ordini` (solo socio collegato, solo dati propri, query mirate per memberId/chatId); parsing/formattazione puri con test. Prova live sul bot resta a collegamento Filippo; nessun invio ai soci nei test.
- [x] **Verifica già presenti, non duplicati**: magazzino/giacenze vestiario e QR tessera/check-in esistono già (area socio, tessera, gestione check-in/vestiario); cache contenuti pubblici con TTL/tag/stale-if-error esiste già (`content-cache.ts`), cache HTML/ISR resta voce C4.

## Wave master prompt 2027-01-01 (audit 2 lane)

- [x] **A1 P0 collegamento socio**: registrazione libera crea richiesta separata; collegamento a scheda importata solo con approvazione admin dopo verifica email e identità forte/email scheda, niente auto-merge/impersonificazione.
- [x] **A2 token reset monouso**: impronta `tokensValidAfterTime` nel MAC; dopo il reset il link muore.
- [x] **A3 MFA re-auth**: password corrente per setup TOTP e rigenerazione recovery code (disattivazione gia protetta).
- [x] **B1 loading.tsx** gestione/area/sito; **B2 push allowlist** host noti; **B3 webhook/cron safeEqual** a tempo costante.
- [x] **C1 flag troncamento** log warning `listAllDocs` al cap; paginazione liste gestione resta.
- [x] **C2 SubmitButton pending** client con `useFormStatus`, adottato in Sicurezza MFA; adozione meccanica completata (134 pulsanti, 57 file); `loadOrError` introdotto e adottato in Utenti/Soci/Audit/Check-in (lane 4 sotto); adozione nelle altre pagine resta.
- [x] **C3 CI docker build + npm audit** (run verde); supabase-admin 14 fatto, vitest resta.
- [ ] **C4 cache HTML pubblico** (revalidate pagine statiche), ricerca globale cap/indice, N+1 vestiario.
- [ ] **D cleanup**: scaffold Supabase Auth, parser import unificato, split actions.ts, contrasto floor.


Aggiornata al **2026-12-28**. Distingue chiaramente:
- **completato nel codice** (con test/CI/build, elenco in `docs/STATUS.md` §3);
- **verifiche manuali** (con priorità e criteri di accettazione in `docs/STATUS.md` §4);
- **lavoro futuro** (backlog tecnico e funzionalità, sotto).

Fonti: [`docs/ARCHITECTURE.md`](ARCHITECTURE.md), [`docs/STATUS.md`](STATUS.md), [`docs/DATA_MODEL.md`](DATA_MODEL.md), [`docs/DECISIONS.md`](DECISIONS.md), [`docs/OPERATIONS.md`](OPERATIONS.md).

## Priorità e stato

- **P0** = blocca l'uso reale del gestionale o la sicurezza dei dati.
- **P1** = necessaria per dichiarare il servizio completo, sicuro e ripristinabile.
- **P2** = miglioramento o funzione opzionale.
- Stato: `[x]` completato nel codice e coperto da test/CI/build; `[~]` codice completo ma verifica manuale aperta; `[ ]` da fare.

## 1. Prossimi passi di consolidamento (in ordine)

Le verifiche manuali aperte e i criteri di accettazione completi sono nella tabella di `docs/STATUS.md` §4. Qui l'ordine di lavoro:

1. `[ ]` **P0 — Sessione reale staff e socio dopo le consegne del 2026-12-25→27**  
   Verificare login, pagine recenti, filtri/stampe, incasso parziale e saldo con doppio invio idempotente e ricevuta. Accettazione: nessun errore, un solo pagamento/ricevuta/audit per richiesta, stato e importi corretti.
2. `[ ]` **P0 — Email ai soci e webhook**  
   Verificare dominio Resend o configurare SendGrid/Brevo; inviare email di test a indirizzo esterno, verificare verifica/reset, marketing con `List-Unsubscribe` e un evento webhook. Accettazione: consegna reale e aggiornamento di consegna/consenso/audit.
3. `[ ]` **P0 — Stripe Checkout con chiavi di test**  
   Configurare `STRIPE_SECRET_KEY`/`STRIPE_WEBHOOK_SECRET`, webhook `/api/webhooks/stripe`, pagare quota/rata/ordine con carta di prova. Accettazione: un solo pagamento registrato, ricevuta e audit; retry webhook idempotente; eventi annullato/scaduto/fallito annotati.
4. `[~]` **P1 — Collaudo QA dei flussi principali in ambiente isolato**  
   Preparare un piano per ambiente QA senza dati personali reali né email/pagamenti reali: iscrizione pubblica con firma, email/notifiche, pagamenti parziali e completi, ricevute, export e certificazione 730. Accettazione: per ogni prova ambiente/versione, prerequisiti, passaggi, atteso/osservato, evidenza non sensibile, esito e problemi residui; nessun esito simulato. **Piano e registro consegnati in [`docs/QA.md`](QA.md); esecuzione live bloccata: mancano un ambiente QA isolato (progetto Supabase e bucket S3 dedicati, credenziali e casella email di prova), requisiti esatti in `docs/QA.md` §1.1.**
5. `[~]` **P1 — Verifica backup e ripristino in ambiente isolato**  
   Provare lo ZIP completo su progetto/bucket separato, inclusi file con bucket popolato, conservazione segreti e ritenzione ultimi 7. Accettazione: dati e file ripristinati confrontati con l'origine, differenze spiegate, esito registrato. **Piano e registro consegnati in [`docs/QA_BACKUP.md`](QA_BACKUP.md); esecuzione live bloccata: mancano due installazioni QA isolate (A e B) con progetti Supabase e bucket S3 separati e credenziali di prova.**
6. `[x]` **P1 — Operazioni ripetibili in `docs/OPERATIONS.md`**  
   Procedure passo-passo per configurazione locale/QA, ruoli e permessi, ciclo pagamento/ricevuta, email/notifiche, backup/ripristino, errori e audit. Accettazione: ogni affermazione collegata a codice/configurazione/test; ciò che non è verificabile indicato come attività aperta, senza segreti o URL privati.
7. `[ ]` **P1 — MFA/reset/verifica, import e documenti reali, cron schedulato/keepalive, deploy produzione, CSP `enforce`**  
   Singole verifiche con criteri in `docs/STATUS.md` §4; eseguirle dopo i punti P0 e prima di dichiarare il servizio in esercizio.
8. `[ ]` **P2 — Documentazione e rapporto finale di consolidamento**  
   Tabella per priorità con rilievo, stato verificato, file modificati, test, esito e rischio residuo; separare codice corretto, verificato ma non modificato, non verificabile senza ambiente/credenziali e decisioni del proprietario. Nessun merge, push o deploy automatico dal rapporto.

## 2. Backlog tecnico (lavoro di codice)

- `[ ]` **P1 — Completare gli upgrade major residui** (`supabase-admin`, `vitest`) uno alla volta con CI verde a ogni passo. TypeScript 7, Supabase client 13, supabase-tools 16, postcss, actions e Tailwind 4 sono già aggiornati.
- `[ ]` **P1 — Validazione condivisa degli input e limiti body** per le azioni/route che non usano ancora gli helper comuni; i controlli magic-byte su upload sono già attivi in `src/lib/object-storage.ts`.
- `[ ]` **P1 — Query mirate e paginazione nelle liste del gestionale**, eliminando caricamenti fino a 5000 documenti e troncamenti silenziosi; la home usa già `countDocs` per i conteggi.
- `[ ]` **P1 — CI gate lint, audit dipendenze e build Docker + smoke E2E** (Playwright o equivalente); oggi la CI esegue solo `npm ci`, typecheck, Vitest e build.
- `[ ]` **P2 — Pulizia di dead code, asset e documenti storici**, etichette residue e configurazioni non usate (blocchi `functions`/`hosting` in `supabase.json`, scaffold Supabase se non serve, dipendenze legacy); nessun cambio provider in questa voce.
- `[ ]` **P2 — Export dalla dashboard** per soci, tesseramenti, pagamenti, ordini e iscrizioni, completando gli export già presenti nelle liste e nella scheda socio.
- `[ ]` **P2 — Sentry e uptime esterni** (dipendono dalla disponibilità di account/DSN del club); `/api/health` e `/api/ping` sono già pronti.

## 3. Funzionalità future (P2/P3)

- `[ ]` **WhatsApp/SMS** come canale di soccorso per avvisi urgenti, solo con consenso esplicito e valutazione del club.
- `[x]` **Digest settimanale staff** configurabile (spento di default) con scadenze di certificati e tesseramenti dei prossimi 30 giorni, quote in scadenza, iscrizioni eventi e ordini vestiario da gestire, destinatari filtrati per permessi pertinenti, deduplica settimanale e anteprima in Comunicazioni; usa la coda notifiche e `reminder_dispatches`.
- `[x]` **Riepilogo mensile spese** agli amministratori (spento di default) con totale, numero movimenti, totali per categoria e fornitori principali del mese precedente, inviato il primo giorno del mese via coda notifiche agli utenti con permesso impostazioni, deduplica mensile in `reminder_dispatches` e audit `spesa.digest-mensile`.
- `[ ]` **Eventi**: uscite RSVP e QR bonifico SEPA (dopo il go-live reale); iscrizioni eventi con Stripe, rimborsi e ricevute PDF restano da decidere con il club.
- `[x]` **Prima nota contabile per il commercialista**: export CSV/XLSX filtrabile per stagione e periodo, con conto, importo lordo e netto, riferimento Stripe e riepilogo per conto, dalla pagina Pagamenti e dall'export del gestionale.
- `[x]` **Chiusura di stagione** (riepilogo e archivio di fine stagione): sezione «Chiusura stagione» nella pagina Stagioni con soci attivi, tesseramenti pagati e da pagare, totale incassato, eventi e ordini; conferma digitata «CHIUDI»; salvataggio in `settings/seasons` di data, autore e riepilogo immutabile, audit `stagione.chiusura`, stato Chiusa e riepilogo archiviato in sola lettura.
- `[ ]` **Invito da link** firmato monouso per iscrizioni gestite dalla segreteria.
- `[x]` **Più tutori per i soci minorenni**: anagrafica con più tutori (nome, contatto, relazione, tutore principale), gestione dalla scheda socio e dal modulo di iscrizione pubblica, comunicazioni e promemoria ai tutori, nucleo familiare in scheda e nel libro soci.
- `[x]` **Invito operatori da link firmato monouso**: dalla pagina Utenti e ruoli invito con nome, email, ruolo e scadenza, email dalla coda notifiche, schermata pubblica `/invito/[token]` con password e attivazione, invito consumato in transazione e account creato o aggiornato con il ruolo; elenco degli inviti con stato, revoca e rigenerazione con nuovo token.
- `[x]` **Riepilogo nuclei familiari e quote**: pagina `/gestione/famiglie` con raggruppamento dei soci minorenni per tutore in comune, contatti dei tutori, minori collegati, dovuto/pagato/saldo per stagione e link alle schede socio.
- `[ ]` **Famiglia e tutori**: quote familiari (sconto o quota unica per nucleo).
- `[ ]` **i18n EN** per il sito pubblico (il gestionale resta italiano) e miglioramenti UX da smoke test reali.
- `[x]` **Allegati PDF nelle comunicazioni**: fino a tre documenti PDF (massimo 10 MB ciascuno) caricati nel namespace `media/` dal composer, mostrati nell'anteprima e nell'email con nome e link di download da `/api/media`, riferimenti in `messages.attachments` e pulizia degli allegati orfani.
- `[ ]` **Altri allegati non immagine** nelle comunicazioni (oltre ai PDF) e ottimizzazione dei loghi sponsor/rifiniture PWA.
- `[ ]` **Cloud Scheduler** come alternativa al cron GitHub, se il club attiva la fatturazione Google Cloud; **dominio proprietario** se il club lo richiede.

## 4. Completato nel codice (riferimento)

Tutte le voci seguenti sono implementate, coperte da test unitari dove c'è logica pura e verificate da CI/build; lo stato delle prove live è in `docs/STATUS.md` §3–4.

- **Piattaforma**: Next.js 16 App Router, Docker `standalone`, Supabase Auth + database Supabase + Admin SDK, storage S3 (Supabase Storage), PWA, CSP con nonce, rate limiting, audit, export/import, backup ZIP e ripristino.
- **Sito e contenuti**: home, club, news, eventi (con «Aggiungi al calendario» Google e download `.ics` del singolo evento), vestiario, diventa socio, contatti, privacy, feed ICS/RSS, sitemap/robots, guida `/guida` e `/llms.txt`, rendiconto pubblico `/trasparenza`, cache contenuti, sessione header client.
- **Area soci**: profilo, certificati/documenti, tesseramenti e rate, pagamenti e ricevute, ordini vestiario, eventi e iscrizioni, comunicazioni, preferenze, QR check-in, tessera stampabile.
- **Gestione**: dashboard, ricerca globale con sezioni filtrate per permessi (inclusi spese e fornitori con `payments.manage`, tesseramenti con `memberships.manage`, verbali con `members.read`), soci e certificati, tesseramenti/quote/ricevute/730, vestiario e consegne, eventi (ricorrenze, duplicazione, ICS, campi personalizzati, check-in, stampe, iscrizioni, promozione dalla lista d'attesa con email), iscrizioni pubbliche con consensi e firma, comunicazioni multi-canale con statistiche e segmenti, mailing, contenuti/sponsor/messaggi, import/export, utenti/ruoli/permessi fail-closed, stagioni, verbali, libro soci, guida, impostazioni/sistema/messa in esercizio.
- **Pagamenti**: incasso manuale atomico sul residuo, idempotenza, ricevute numerate con vincolo di unicità in concorrenza, prima nota contabile CSV/XLSX con riepilogo per conto, anagrafica fornitori con ricerca, filtro per stato, totale speso e collegamento alle spese filtrate, importazione fornitori da CSV/XLSX con anteprima e possibili duplicati, export CSV/XLSX dell'anagrafica fornitori, registro delle spese del club con filtri per anno, periodo, categoria, testo, metodo e fornitore, importazione spese da CSV/XLSX con anteprima, scarti e possibili duplicati, ricevute allegate, totali, riepilogo per fornitore con filtro diretto, stampa del riepilogo filtrato, budget mensile per categoria ed export CSV/XLSX, bilancio annuale di incassi e spese con confronto tra due anni a scelta (riepilogo, categorie e variazioni mensili) e filtro per periodo dell'anno («Dal mese»/«Al mese», predefiniti gennaio e dicembre), export CSV/XLSX e stampa A4 del confronto e del bilancio filtrati per periodo, riepiloghi, Stripe Checkout opzionale e webhook idempotente.
- **Automazioni**: ciclo cron unico, promemoria (inclusi i promemoria eventi agli iscritti nelle 48 ore precedenti), avvisi agli iscritti quando cambia data, ora o luogo di un evento, digest settimanale staff, riepilogo mensile spese agli amministratori con anteprima in Comunicazioni e stato dei budget per categoria, bilancio annuale agli amministratori il primo gennaio, avviso agli amministratori quando una spesa supera il budget mensile della categoria, coda notifiche con claim/retry, solleciti singoli e in blocco, backup pianificato, cron e keepalive GitHub Actions, Cloud Scheduler opzionale.

## Come procedere

1. Leggere `AGENTS.md` e `docs/STATUS.md` prima di ogni modifica; mantenere allineati `docs/ARCHITECTURE.md`, `docs/DATA_MODEL.md` e `docs/STATUS.md`.
2. Un ramo `feat/...`, `fix/...` o `docs/...` per obiettivo, una PR verso `main`, commit in italiano, CI verde prima dell'unione, build anteprima verificata.
3. Le voci con `[ ]` non hanno codice completo; le voci `[~]` sono già nel codice e richiedono solo la verifica manuale descritta in `docs/STATUS.md` §4, senza inventare esiti.
4. Non introdurre segreti o URL privati nei documenti; usare variabili d'ambiente e nomi dei file come riferimento.


## Ruoli, permessi e controllo browser per lato utente (Filippo, 2027-01-01)

- `[x]` **Matrice ruoli chiara e decidibile dall'admin**: socio base (solo area socio), socio attivo, segreteria, tesoreria, responsabile vestiario, responsabile eventi, comunicazioni, incaricato MyACSI, admin. L'admin crea/modifica ruoli e permessi da Utenti e ruoli, assegna a soci/operatori, vede anteprima "cosa vede questo ruolo" prima di salvare; nessuna confusione tra scheda socio, account login e ruolo staff.
- `[ ]` **Controllo diretto browser per ogni lato utente**: account di prova dedicati per socio base, segreteria, vestiario, MyACSI, admin; Muse verifica dal browser ogni funzione per ruolo (menu visibili, permessi negati, ordini, certificati, inviti, comunicazioni, MyACSI, impostazioni) e riporta matrice ok/ko prima di ogni chiusura.
- `[ ]` **MyACSI parallelo completo**: sync approvata tesseramenti, anagrafica completa, certificati/scadenze, documenti societari, foto e tesserini nel bucket privato collegati alla scheda; modifiche gestionale generate come lista da riportare su MyACSI, nessuna scrittura automatica là senza approvazione Filippo, file temporanei cancellati.

## Migrazione Supabase -> Supabase (Filippo, 2027-01-01)

- `[~]` **Predisposizione in branch**: schema JSONB + adapter dati/auth dietro flag `DATA_BACKEND`/`AUTH_BACKEND`, default Supabase/database Supabase, script export/import/backup, test mock. Vedi `docs/STATUS.md`.
- `[ ]` **Passi Filippo/hosting (nomi soltanto)**: su Render impostare `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (service role, la incolla Filippo), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; applicare la migration SQL nel progetto Supabase `pedale` (SQL editor o CLI) con approvazione esplicita; NON impostare ancora i flag a `supabase`.
- `[ ]` **Taglio controllato**: dopo reset quota database Supabase (~09:00 CET) export con `scripts/migrazione-supabase.mjs export` (file protetto, mai Git/chat), import su Supabase, confronto conteggi per collezione, backup dump su bucket privato, poi `DATA_BACKEND=supabase` + `AUTH_BACKEND=supabase` su Render, smoke login/admin/socio/ordini/certificati, monitoraggio health. Rollback: flag a `database`/`supabase` (dati database Supabase intatti finche non si scrive sul nuovo backend: dopo scritture Supabase il rollback richiede export inverso).
- `[ ]` **Utenti esistenti / password**: gli hash Supabase NON sono migrabili in Supabase Auth. Account ricreati con stessa email e password da reimpostare: invito reset/wizard attivazione a ogni socio/operatore (link monouso esistenti), admin per primo con verifica immediata. `userId` nelle schede va rimappato al nuovo uid Supabase in fase import (tabella di corrispondenza email -> nuovo uid) oppure scheda ricollegata al primo login verificato.
- `[ ]` **Rinforzi prima del definitivo**: transazioni atomiche via RPC SQL (pagamenti/ricevute/inviti), push-down filtri JSONB, revoca refresh token Supabase al reset password, backup dump schedulato giornaliero con ritenzione e restore provato, rimozione dipendenze Supabase solo a migrazione consolidata.

## Preparato in locale 2027-01-01 (dominio/Stripe sospesi)
- Contenuti: catalogo 34 capi/foto da PDF Filippo; sponsor/social URL mancanti nei materiali, non inventati (campi Facebook/Instagram già in Impostazioni).
- Eventi/news: avviso email+Telegram bot/canale+inapp opt-in, anteprima/approvazione admin prima invio massa (`src/lib/publish-notify.ts`).
- Ruoli multipli: permessi uniti, test dedicato; UI assegnazione da verificare live dopo DB.
- MyACSI: parser Excel mapping anagrafica/tessera/certificato + preview diff (`src/lib/myacsi-import.ts`), dati reali mai in Git/test.
- Foto: manifest 34 capi `docs/manifest-foto-vestiario-2027.json` per upload batch dopo DB.

## Locale 2027-01-01 sera (dominio/Stripe sospesi)
- [x] Transazioni Supabase atomiche: RPC `documents_apply_ops` versionata + adapter/batch/transazione con guard `updatedAt`, test mock. Applicazione hosted resta approvazione Filippo.
- [x] Parser ordini storici vestiario 2027 (`src/lib/historical-clothing-orders.ts`): oggetti/testo delimitato/libero, preview soci/articolo-taglia/totali/errori, test sintetici. Import reale dopo DB + approvazione.
- [x] Matrice QA ruoli/lati `docs/QA_RUOLI.md` + test multi-ruolo unione/negazioni/fail-closed. QA browser live dopo taglio.
- [x] Checkbox pubblicazione eventi/news: crea bozza avviso email+Telegram+inapp `bozza_da_approvare`, approvazione/invio da Comunicazioni. Nessun invio massa automatico.
- [x] Fallback database Supabase: cache contenuti TTL allungati, stale-if-error con backoff 60s, slug limit 2.
- [ ] Resta hosted/manuale: variabili Supabase Render (Filippo), migration SQL approvata, export/import dopo reset quota, foto 34/34, Telegram codice, MyACSI import approvato, inviti/duplicati, QA browser, MFA Filippo. Dominio finale e Stripe **sospesi** per scelta Filippo.

- [x] Demo locale completa senza online per correggere gestione/soci prima del taglio Supabase (docs/DEMO_LOCALE.md).

## Piano domani 2027-01-02 (Filippo, 2027-01-01 notte)

Stato: ricostruzione Supabase importata e verificata per conteggi (1.076 documenti: 121 soci, 107 tesseramenti, 93 certificati, 34 capi con foto, 81 ordini storici / 337 righe, 19 sponsor); produzione con flag DB+Auth Supabase, health ok prima della pausa. Render produzione e demo **sospesi da Filippo**, da riattivare con Resume. GitHub pubblico verificato senza file/documenti personali: dati soci solo in Supabase/locale protetto. Dominio e Stripe restano sospesi.

Ordine domani:
1. Resume Render produzione+demo, health/pagine pubbliche/mappa/vestiario/sponsor.
2. Registrazione admin Filippo (password impostata da lui), verifica ruolo admin e collegamento scheda.
3. Smoke reale gestione/soci/vestiario/MyACSI/comunicazioni/impostazioni/area, ruoli multipli e negativi.
4. Telegram: generazione codice, collegamento bot, notifica reale.
5. Documenti MyACSI (documenti club + tesserini) nel bucket privato, metadati collegati, cancellazione temporanei dopo verifica.
6. Pulizia duplicati soci completata nel reload corretto; totale ordini storici chiuso dal foglio originale: 78 ordini/279 righe/312 pezzi/13.965 euro verificati in produzione.
7. Inviti wizard soci a scaglioni, MFA Filippo.
8. Solo dopo smoke completo: eliminare servizio demo Render e branch demo, verificare produzione resta online.
9. Backup dump Supabase privato + prova ripristino isolata; privacy audit GitHub periodico.

## Brainstorming nuove funzioni/correzioni (valutazione 2027-01-01)

Criteri: impatto club, costo free, rischio privacy, riuso codice esistente. Priorità P0 domani, P1 settimana, P2 dopo stabilità.

| Priorità | Idea | Impatto | Costo | Note |
|---|---|---|---|---|
| P0 | Dashboard KPI operativa: soci attivi, certificati in scadenza/mancanti, quote da incassare, ordini da consegnare, eventi prossimi, alert | Alto | Free | Dati gia in Supabase, prima schermata decisionale |
| P0 | Backup Supabase dump automatico bucket privato + restore drill | Alto | Free | Indipendente dal provider, verifica conteggi |
| P0 | Privacy audit GitHub + secret scanning | Alto | Free | Repo pubblico, controllo periodico file personali |
| P1 | Calendario uscite con RSVP, ritrovo su mappa, meteo link, promemoria Telegram/email | Alto | Free | Riusa eventi/iscrizioni/mappa |
| P1 | QR tessera socio + check-in uscite/eventi | Alto | Free | QR gia in area, estendere presenze |
| P1 | Magazzino vestiario: giacenze taglie, consegne, riordino distributore | Alto | Free | Da ordini storici/campagna |
| P1 | Notifiche intelligenti: scadenze certificato/quota/ordine, digest staff, anti-spam | Alto | Free | Brevo/Telegram/push gia presenti, approvazione admin |
| P1 | Accessibilità/mobile audit reale iPhone/Android, tap target, contrasto, tabelle | Medio-alto | Free | QA per lato utente |
| P1 | Performance cache pubbliche/ISR, immagini ottimizzate, query JSONB indicizzate | Medio | Free | Riduce spin-down percepito e letture |
| P2 | Mappa percorsi GPX: upload traccia, profilo altimetrico, download | Medio | Free | File in bucket, rendering leggero |
| P2 | Pagamenti bonifico riconciliazione: causale univoca, import estratto CSV, match anteprima | Alto | Free | Niente Stripe finche sospeso, approvazione prima scrittura |
| P2 | Certificati OCR assistito: estrazione scadenza con conferma umana | Medio | Free se locale | Mai automatico senza verifica staff, privacy alta |
| P2 | Sponsor analytics: click logo, scadenze accordi, report visibilità | Medio | Free | Solo aggregati, no tracking invasivo |
| P2 | Ricerca globale indicizzata e filtri salvati gestione | Medio | Free | Dopo volumi reali |
| P2 | i18n EN sito pubblico | Basso-medio | Free | Dopo contenuti stabili |

Correzioni da valutare domani: duplicati soci, attivo MyACSI mancante da dedup, totale ordini incoerente, checklist go-live voce database aggiornata a Supabase, mittente email club verificato, canale Telegram broadcast, foto capi produzione allineate manifest, ruoli segreteria/tesoreria assegnati a persone reali.

## Brainstorming esteso integrazioni/semplificazioni (Filippo, 2027-01-01 notte)

Principio: free prima, privacy by design, approvazione umana per invii/pubblicazioni/pagamenti, niente duplicati, ogni integrazione disattivabile e con fallback manuale/Excel.

### Onde

- **Domani (stabilizzare)**: Resume Render, admin Filippo, smoke reale, Telegram collegamento, documenti MyACSI bucket, duplicati/totali, inviti/MFA, elimina demo, dashboard KPI, backup dump Supabase, privacy audit GitHub.
- **Settimana (valore soci/staff)**: calendario uscite RSVP + ICS/Google Calendar + meteo ritrovo, QR tessera/check-in, magazzino vestiario, notifiche intelligenti digest, PWA push/offline base, WhatsApp share link, Telegram comandi lettura, import/export Excel guidato, accessibilità/mobile, performance cache.
- **Mese (integrazioni)**: Strava/Garmin/Komoot percorsi GPX, Brevo campagne segmentate, sponsor CRM/analytics, foto gallery moderata, SEO/social auto-post con approvazione, firma verbali, contabilità 730/prima nota avanzata, OCR certificati assistito, passkey, API/webhook, dashboard personalizzabile, ruoli granulari avanzati, Supabase realtime mirato.

### Valutazione

| Area | Idea | Priorità | Costo | Privacy/rischio | Semplificazione |
|---|---|---|---|---|---|
| Percorsi | Strava club/routes link, Komoot GPX, Garmin Connect link; import GPX manuale prima API | P2 | Free link/GPX, API da verificare | Consenso atleta, no sync salute | Un percorso, tre link, download GPX |
| Uscite | Meteo ritrovo Open-Meteo, allerta pioggia/vento, abbigliamento consigliato | P1 | Free | Solo luogo evento | Card uscita unica |
| Calendario | ICS feed personale, Google Calendar add, RSVP/lista attesa | P1 | Free | Token feed revocabile | Un tap iscrizione+calendario |
| Messaggi | WhatsApp share `wa.me`/share sheet, no invio massivo automatico | P1 | Free | Numeri mai esposti | Condividi evento/ordine |
| Telegram | Comandi /uscite /scadenze /ordini /aiuto, canale broadcast, bot staff | P1 | Free | Collegamento codice monouso | Menu bot semplice |
| Email | Brevo campagne segmentate, template, statistiche, opt-out | P2 | Free entro limiti | Consenso marketing separato | Wizard campagna approvazione |
| Dati live | Supabase realtime solo notifiche/check-in/dashboard, storage foto/documenti | P2 | Free entro limiti | RLS/service role, no dati sensibili realtime | Aggiornamenti senza refresh dove serve |
| PWA | Offline shell, cache pagine chiave, push scadenze, install prompt | P1 | Free | Push opt-in granulare | App senza store |
| Identità | QR tessera dinamico, NFC tessera fisica opzionale, check-in staff | P1 QR, P2 NFC | QR free, NFC costo tessere | QR firmato scadenza breve | Scan unico |
| Certificati | OCR assistito scadenza/nome, conferma staff, alert duplicati | P2 | Free locale se possibile | Documento sanitario, mai auto-approvazione | Meno inserimento manuale |
| Verbali | Firma digitale semplice/OTP, hash documento, archivio versioni | P2 | Free interno, qualificata a pagamento | Valore legale da confermare | Approva/firma in un flusso |
| Contabilità | Prima nota, 730, riconciliazione bonifici CSV, causali univoche, export commercialista | P1/P2 | Free | Dati finanziari, anteprima match | Chiusura mese guidata |
| Sponsor | CRM sponsor, scadenze, pacchetti, click logo aggregati, report PDF | P2 | Free | No tracking invasivo | Scheda sponsor unica |
| Foto | Gallery eventi moderata, consenso, compressione, download ZIP | P2 | Free storage entro limiti | Volti/minori consenso | Upload da telefono |
| Social/SEO | OG dinamici, sitemap, bozze social da news/eventi con approvazione, no auto-post cieco | P2 | Free | Credenziali social staff | Pubblica una volta, bozze ovunque |
| Accessibilità | WCAG contrasto, focus, screen reader, tap target, reduced motion | P1 | Free | Inclusione | UI chiara per tutti |
| Performance | ISR/cache pubbliche, immagini responsive, query indicizzate, bundle split | P1 | Free | Meno dati esposti | Pagine rapide mobile |
| Sicurezza | MFA TOTP, passkey/WebAuthn, sessioni dispositivi, audit log esportabile | P1 MFA, P2 passkey | Free | Recupero account sicuro | Login rapido sicuro |
| Ruoli | Permessi granulari, preset, anteprima cosa vede, multi-ruolo, scadenza incarico | P1 | Free | Fail-closed | Admin assegna senza confusione |
| Excel | Import/export guidato soci/ordini/pagamenti/magazzino, template, anteprima errori | P1 | Free | File sensibili cancellati dopo uso | Fallback sempre |
| API | API read-only token, webhook eventi firmati, integrazioni future | P2 | Free | Scope minimi, rate limit | Collegare senza duplicare |
| UI | Wizard one-click invito socio, ordine, evento, campagna; dashboard personalizzabile widget | P1 wizard, P2 dashboard | Free | Conferme azioni critiche | Meno clic, niente doppioni |

### Da non fare ora

Dominio/Stripe sospesi; WhatsApp Business API a pagamento; sync salute Strava/Garmin invasiva; OCR auto-approvante; auto-post social senza approvazione; NFC prima QR; realtime ovunque; nuove app native.
- [x] Invito socio: errori chiari specifici, niente falso pendente se email fallisce, schede non invitabili senza pulsante.
- [x] Attivazione invito idempotente: elaborazione/completato espliciti, doppio submit e post-step non mostrano falso link scaduto, claim interrotto recuperabile, token legacy compatibili.
