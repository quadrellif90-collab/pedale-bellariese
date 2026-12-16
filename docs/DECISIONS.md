# Decisioni tecniche (ADR sintetici)

## 1. Appwrite Cloud come backend unico

**Scelta**: Appwrite Cloud (TablesDB, Auth, Storage, Functions) in regione UE.
**Perché**: scelta dell'utente; offre in un solo prodotto database relazionale a tabelle, autenticazione, storage e cron. Rispetto a Oracle (solo infrastruttura) riduce di molto il lavoro operativo. Il progetto Supabase già collegato (usato da altri progetti) non viene toccato.
**Conseguenze**: il piano Start è consigliato per backup, SMTP personalizzato e niente pausa; lo schema è gestito dal bootstrap applicativo, non da migrazioni SQL.

## 2. Next.js server app invece di client SDK nel browser

**Scelta**: tutte le operazioni su Appwrite passano dal server Next.js con API key; il browser non usa l'SDK Appwrite.
**Perché**: protegge le chiavi, centralizza RBAC e regole di business, evita di esporre permessi granulari Appwrite e semplifica l'audit. Le sessioni sono cookie HttpOnly.
**Conseguenze**: più carico sul server e una API key con scope ampi (da trattare come segreto critico). Le tabelle restano senza permessi: qualsiasi accesso client diretto fallisce.

## 3. Autenticazione e ruoli applicativi

**Scelta**: Appwrite Auth per account e sessioni; ruoli/permessi in tabelle applicative (`roles`, `role_permissions`, `user_roles`) con matrice configurabile.
**Perché**: i team Appwrite non offrono la matrice di permessi granulare richiesta; il modello a ruoli applicativi è più semplice da spiegare e modificare agli operatori.
**Conseguenze**: i controlli vanno ripetuti in ogni pagina/azione (helper `requireStaffPage`/`requirePermission`).

## 4. Pagamenti manuali

**Scelta**: registro `payments` con contanti, bonifico, POS; nessun PSP.
**Perché**: richiesta dell'utente per la prima versione; il club gestisce quote e ordini con incassi tradizionali.
**Conseguenze**: la riconciliazione è manuale; lo stato pagamento viene aggiornato dall'operatore.

## 5. Comunicazioni: Brevo + Bot API + Web Push VAPID

**Scelta**: Brevo per email, Bot API per Telegram, Web Push standard con VAPID per il push; Appwrite Push non usato per il background.
**Perché**: Appwrite Messaging non copre Telegram e, sul web, Appwrite Push notifica solo con scheda aperta; Brevo è EU, economico e adatto anche alla mailing list; Web Push standard è l'unico modo per notificare una PWA in background (iOS 16.4+ installata).
**Conseguenze**: tre integrazioni esterne da configurare; la coda e i log consegne sono nostri.

## 6. Scheduler tramite Function Appwrite

**Scelta**: Function `tick` ogni 10 minuti che chiama `/api/cron/run`; logica nel server Next.js.
**Perché**: FreeMilk non offre uno scheduler e Appwrite Functions è incluso nel backend scelto; tenere la logica nel server evita duplicazione.
**Conseguenze**: serve `APP_URL` pubblico e un segreto condiviso; deploy della Function fatto dal bootstrap via Server SDK. In caso di errore si può lanciare il ciclo manualmente.

## 7. Schema nel codice e bootstrap idempotente

**Scelta**: `schema.ts` come fonte di verità; bootstrap crea tabelle/colonne/indici/bucket; nessuna migrazione SQL.
**Perché**: niente terminale/CLI nel flusso FreeMilk; il bootstrap rende il progetto replicabile e CI-friendly. Il repository resta la fonte di verità per agenti.
**Conseguenze**: modifiche distruttive richiedono procedure manuali/backup; le colonne sono tutte opzionali e validate dall'app.

## 8. Import con anteprima

**Scelta**: CSV/XLSX con mapping euristica di intestazioni italiane + ZIP di PDF; prima analisi, poi import; certificati importati `in_attesa`.
**Perché**: l'utente deve importare anche certificati e documenti PDF; non fidarsi dell'estrazione automatica di dati sanitari.
**Conseguenze**: l'anteprima non conserva i file: per confermare bisogna ricaricarli. I PDF non vengono analizzati nel contenuto.

## 9. Rate limiting applicativo condiviso

**Scelta**: contatori per IP (e IP+email sul login) in un modulo server (`src/lib/rate-limit.ts`), salvati nella tabella `rate_limits` con id = hash della chiave e incremento atomico (`incrementRowColumn`); ripiego su una mappa in memoria se Appwrite non risponde. Le righe scadute da oltre un giorno le rimuove il cron. Appwrite applica comunque i propri limiti su API e auth.
**Perché**: protezione su login e moduli pubblici valida anche con più istanze del server, senza dipendenze esterne; la chiave è un hash, così email e IP non finiscono in chiaro nel database.
**Conseguenze**: serve la tabella `rate_limits` (creata dal bootstrap); se Appwrite non risponde il limite torna per istanza; il conteggio è una finestra fissa, non scorrevole.

## 10. GDPR: export JSON e anonimizzazione irreversibile

**Scelta**: export JSON da area soci e da gestione; anonimizzazione da scheda socio che elimina file, account e dati anagrafici, conservando i soli movimenti contabili non identificativi.
**Perché**: soddisfare accesso e cancellazione senza perdere la riconciliazione di quote e pagamenti.
**Conseguenze**: l'azione di anonimizzazione non è annullabile, richiede conferma digitata e non può essere eseguita sul proprio account; i file vengono rimossi dal bucket privato.

## 11. MFA TOTP con Appwrite Auth

**Scelta**: usare gli endpoint MFA di Appwrite Account (TOTP, challenge, codici di recupero); attivazione per operatori da Gestione → Sicurezza MFA; challenge di login su `/mfa`.
**Perché**: Appwrite Auth gestisce già segreti TOTP, verifica e recovery code; evitare una seconda libreria TOTP e una tabella di segreti.
**Conseguenze**: serve email verificata come primo fattore (Appwrite richiede più di un fattore per attivare MFA); il segreto di setup e i codici di recupero restano solo in cookie HttpOnly temporanei e non nel database; un solo autenticatore TOTP per account.

## 12. Messa in esercizio guidata (Fase 0)

**Scelta**: una pagina Gestione → Messa in esercizio con controlli automatici (variabili d'ambiente, tabelle e bucket Appwrite, amministratori, soci, certificati in attesa, quote, Function cron, bot Telegram) e verifiche manuali (backup, operatori/MFA), separate nel conteggio. I controlli dal vivo partono solo con «Esegui verifica» e non modificano dati; la logica pura è in `src/lib/setup-check.ts`, con test unitari.
**Perché**: la Fase 0 è fatta di passaggi operativi che si sbagliano facilmente (chiavi mancanti, dominio non tra le Web platform, cron non distribuita); meglio uno stato leggibile che una checklist a memoria.
**Conseguenze**: lo stato di Appwrite si legge solo su richiesta (una chiamata in più quando si preme «Esegui verifica»); backup e MFA operatori restano verifiche a mano e non entrano nel conteggio automatico; ogni verifica lascia una voce nel registro attività.
