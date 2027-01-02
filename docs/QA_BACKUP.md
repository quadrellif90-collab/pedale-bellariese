# Collaudo backup e ripristino in ambiente isolato — piano e registro

Aggiornato al **2027-01-02** (prova isolata locale aggiunta; esecuzione su due installazioni QA reali ancora bloccata). Questo documento è il piano e il registro della verifica completa di backup e ripristino su una **seconda installazione isolata**, senza dati né ambienti di produzione. Regola: il ripristino si dichiara riuscito solo se è stato eseguito e registrato con evidenza; se mancano ambiente o credenziali le prove restano `BLOCCATE` e sono indicati i requisiti esatti. Non inserire segreti, chiavi, URL privati o dati personali reali.

Riferimenti: `docs/OPERATIONS.md` §5 (backup e ripristino), `docs/QA.md` (piano QA generale), `docs/STATUS.md` §4 (verifica manuale aperta), `docs/ROADMAP.md` §1.

## 1. Stato del collaudo

- **Stato complessivo**: piano pronto, **esecuzione live bloccata**. Nessuna prova `QA-BR-01`–`QA-BR-06` è stata eseguita: 0 passate, 0 fallite, 6 bloccate. Il ripristino **non** è dichiarato riuscito.
- **Versione di riferimento**: commit `18a8583` su `main` (2026-12-28), versione applicazione `1.0.0` (`package.json`); il codice applicativo non è cambiato rispetto a `ddb5586`.
- **Ambiente QA**: **non disponibile**. Non esistono due installazioni isolate (origine A e destinazione B) con progetti Supabase e bucket S3 separati né le credenziali di prova.
- **Anteprima disponibile**: il build di anteprima del progetto risponde ma **non è un ambiente QA isolato** (configurazione del progetto del club, identità di progetto/bucket non dichiarata); non è stato usato per backup, ripristini o scritture per non toccare dati di produzione. Il solo controllo di lettura dell'anteprima è registrato in `docs/QA.md` §2.
- **Verifiche automatiche di supporto**: `tests/backup.test.ts` copre le funzioni pure di formato, pianificazione, ritenzione, mascheramento segreti (coppia VAPID intera), fusione di `settings/system` (segreti mai importati dal backup), validazione manifest, parsing NDJSON e limiti ZIP (compresso/espanso/voci/duplicati/percorsi); `tests/export-redact.test.ts` copre l'oscuramento dei segreti.
- **Prova isolata locale 2027-01-02** (`tests/backup-restore-isolated.test.ts`, store demo in memoria + bucket finto in memoria, sole fixture sintetiche QA, nessuna rete/produzione): backup completo con manifest senza errori e nessun segreto/coppia VAPID nel NDJSON, file `backups/` esclusi; ripristino dati+file su destinazione con segreti propri e sentinelle: socio/file origine ripristinati, sentinelle conservate, segreti e coppia VAPID di destinazione intatti; ZIP non valido/senza manifest rifiutati; backup pianificato giornaliero salvato in `backups/` con ritenzione ultimi 7, stato aggiornato, non ridovuto subito dopo, e default disattivato senza salvataggi. È la prova del codice di backup/ripristino in isolamento locale, **non** la prova QA-BR-01–06 su due installazioni reali separate, che resta bloccata.

### 1.1 Cosa serve per eseguire il collaudo

| Risorsa | Requisito minimo | Stato attuale |
| --- | --- | --- |
| Installazione QA origine **A** | Istanza dell'app costruita dal commit di riferimento, con `APP_URL` proprio e variabili d'ambiente diverse dalla produzione: progetto Supabase A (Authentication email/password + database Supabase con regole/indici), bucket S3 A privato, chiave del service account A, `BOOTSTRAP_ADMIN_EMAIL` di prova. | Da provisionare. |
| Installazione QA destinazione **B** | Seconda istanza separata, stessa versione/commit dell'app, con `APP_URL` proprio, **progetto Supabase B** (Auth + database Supabase) e **bucket S3 B** distinti da A, chiave del service account B e proprio `BOOTSTRAP_ADMIN_EMAIL`. Deve poter partire da dati vuoti o solo con fixture di destinazione. | Da provisionare. |
| Accessi e sessioni | Browser/sessioni separate per amministratore di A e amministratore di B; accesso alla Console Supabase A/B e ai bucket S3 A/B (per confrontare documenti, chiavi, dimensioni e contenuti); spazio per salvare lo ZIP di backup e l'evidenza. | Da predisporre. |
| Strumenti di confronto | Metodo per confrontare conteggi per collezione, valori dei documenti, elenco oggetti e integrità dei file (per esempio dimensioni e hash/checksum dal pannello del bucket o scaricando i file); se non disponibile, confronto a campione documentato come parziale. | Da definire in QA. |
| Dati fixture | Solo dati sintetici descritti al §2, con nomi e identificativi riconoscibili `QA-`; nessun socio, certificato, pagamento o email reale. | Da preparare dopo il provisioning A/B. |
| Cron e ultimo backup | Accesso a Impostazioni → Sistema → «Esegui ciclo ora» (permesso `settings.manage`) su A per il backup pianificato; bucket A scrivibile. | Da verificare in QA-BR-01. |
| Stripe/email/Telegram | Non necessari per questo collaudo; nessun pagamento o invio reale. | Non richiesti. |

### 1.2 Punti da verificare emersi dalla lettura del codice

Da controllare durante l'esecuzione in QA; qui sono rischi o comportamenti attesi, non esiti:

1. **Coppia VAPID nel ripristino**: corretto 2027-01-02 — `vapid_public_key` è ora tra le chiavi oscurate/preservate come la privata, e i segreti non si importano mai dal backup (anche valori reali in vecchi backup vengono ignorati a favore del server; senza valori sul server il bootstrap rigenera la coppia). Verificato nella prova isolata locale; in QA-BR-04 resta da confermare su installazioni reali senza riportare i valori.
2. **Ripristino non transazionale tra dati e file**: `restoreBackupZip` scrive i dati database Supabase a lotti e poi carica i file; se un file fallisce, i dati sono già stati scritti e il risultato riporta `ok` con `files.failed` e avvisi. Verificare gli avvisi e registrare i conteggi, senza dare per scontata una rollback.
3. **Account Supabase Authentication esclusi**: il backup non contiene gli account Auth. I documenti ripristinati in B conservano `members.userId` e `user_roles.userId` dell'origine A: l'amministratore di B deve esistere già in B (creato con `BOOTSTRAP_ADMIN_EMAIL` prima del ripristino) e i soci ripristinati potranno accedere solo dopo la creazione/associazione di un account in B. Verificare l'accesso staff in B dopo il ripristino e annotare il comportamento per i soci.
4. **Sovrascrittura e conservazione**: `batch.set` sul documento con lo stesso id sostituisce l'intero documento (i campi non presenti nel backup vengono rimossi); i documenti non presenti nel backup restano in B. I file del bucket non presenti nello ZIP restano in B; i file con la stessa chiave vengono sovrascritti. Verificare con un secondo ripristino e con fixture sentinella di destinazione.
5. **Collezioni, righe e chiavi sconosciute**: le collezioni non riconosciute, le righe senza id e i file con chiavi non valide vengono saltati e riportati negli avvisi. Verificare che il ripristino non si interrompa e che i conteggi tornino.
6. **Limite di 120 MB sul ripristino**: API e procedura guidata rifiutano ZIP oltre `BACKUP_MAX_RESTORE_BYTES` (120 MB), contenuto espanso oltre 360 MB, oltre 10.000 voci, duplicati e percorsi non validi. Il backup pianificato non viene salvato né segnato riuscito se supera 120 MB o se una collezione non si legge; il manuale resta scaricabile. Con file del club realistici verificare in QA la dimensione dello ZIP.
7. **Segreti e `settings/system`**: il ripristino unisce `settings/system` del backup con i segreti correnti di B (segnaposto `[rimosso nell'export]` sostituiti dai valori di B, segnaposto senza valore corrente rimossi). Verificare che dopo il ripristino cron e webhook di B continuino a funzionare con i segreti di B e che i valori non segreti del backup siano applicati.
8. **Errori per collezione nel backup**: `buildBackupData` registra gli errori di lettura di una collezione in `manifest.data.errors` e nel NDJSON senza interrompere il backup; in condizioni normali `errors` deve essere vuoto. Verificare il manifest.
9. **Audit**: il backup manuale scrive `backup.scarica`, il pianificato `backup.pianificato` (o `backup.errore`), il ripristino `backup.ripristino`; verificare le voci nel registro attività di A/B.

## 2. Fixture sintetiche

Preparare solo dopo il provisioning di A e B, senza dati reali; usare nomi e riferimenti riconoscibili (`QA-`). Annotare gli identificativi sintetici usati nel registro delle evidenze.

**Installazione origine A**
1. Amministratore QA creato con `BOOTSTRAP_ADMIN_EMAIL` di A; accesso al gestionale.
2. Impostazioni sito con un valore riconoscibile (per esempio nome club «QA Origine»), per verificare il ripristino dei dati non segreti.
3. Almeno un socio sintetico con account (per esempio «QA Socio Origine»), un certificato o documento PDF sintetico caricato in `documents/` e un'immagine sintetica caricata in `media/` (con contenuti validi per i controlli magic-byte: PNG/JPEG/PDF). Se serve, anche un pagamento o ricevuta sintetici per verificare il conteggio di altre collezioni.
4. Alcuni record sintetici in altre collezioni (evento, news, iscrizione, ruolo personalizzato) per avere più collezioni popolate e verificare il confronto per tabella.
5. Segreti interni di A generati dal bootstrap in `settings/system` (cron, webhook, VAPID, ecc.): annotare solo dove sono stati verificati, senza copiarne il valore nei documenti.
6. Bucket A: verificare che esistano oggetti in `media/` e `documents/` creati dai fixture; eventualmente aggiungere un file sentinella in `backups/` per verificare che non venga incluso nei file ripristinati.

**Installazione destinazione B**
1. Amministratore QA creato con `BOOTSTRAP_ADMIN_EMAIL` di B prima del ripristino; accesso al gestionale.
2. Impostazioni sito con un valore diverso (per esempio «QA Destinazione»), che dopo il ripristino dei dati deve diventare quello di A.
3. Un documento sentinella solo in B (per esempio un socio «QA Solo Destinazione» con id generato in B) che non esiste nel backup: dopo il ripristino deve restare.
4. Un file sentinella solo nel bucket B (per esempio sotto `media/` o `documents/` con chiave generata in B): dopo il ripristino dei file deve restare.
5. Segreti interni di B generati autonomamente dal bootstrap, diversi da quelli di A; verificare prima e dopo il ripristino che cron e webhook di B funzionino con i segreti di B.

## 3. Casi di prova

Ogni caso riporta ambiente e versione, prerequisiti, passaggi, risultato atteso, risultato osservato, evidenza, esito e problema residuo. Per tutte le prove l'ambiente è **QA isolato non disponibile** (§1.1) e la versione di riferimento è **commit `18a8583` / app `1.0.0`** del 2026-12-28.

### QA-BR-01 — Installazioni A e B isolate e allineate

- **Prerequisiti**: risorse di §1.1 provisionate; URL, credenziali admin e console di A e B disponibili.
- **Passaggi**: aprire `/api/health` su A e su B e verificare `backendConfigured: true`, `storageConfigured: true`, `storageMissing: []`, `components.database: "ok"`, `components.storage: "ok"`. Verificare che A e B usino progetti Supabase e bucket S3 distinti (console/Impostazioni) e che nessuno dei due contenga dati del club reale. Aprire Gestione → Messa in esercizio su entrambe e verificare che non ci siano errori bloccanti; verificare che A abbia i fixture del §2 e B i soli fixture di destinazione. Verificare che la versione applicativa sia la stessa su A e B.
- **Risultato atteso**: entrambe rispondono con health ok e storage ok; progetti Supabase, bucket e credenziali sono separati; nessun dato di produzione; B parte con i soli fixture di destinazione; entrambe le installazioni hanno la stessa versione.
- **Risultato osservato**: non eseguito — manca l'ambiente QA isolato; l'anteprima corrente non è isolata e non è stata usata.
- **Evidenza non sensibile**: da registrare (campi di `/api/health` senza URL/segreti, elenco dei fixture sintetici, conferma di progetto/bucket distinti senza ID sensibili).
- **Esito**: `BLOCCATO`.
- **Problema residuo**: mancano due installazioni QA con progetti Supabase e bucket S3 separati e credenziali.

### QA-BR-02 — Backup manuale completo dell'origine A

- **Prerequisiti**: QA-BR-01; fixture del §2 su A; amministratore A con `settings.manage`; bucket A raggiungibile.
- **Passaggi**: in A aprire Gestione → Impostazioni → Backup completo e premere «Scarica backup completo». Salvare lo ZIP con un nome di evidenza (per esempio `qa-backup-A-<data>.zip`) senza condividerlo fuori dal QA. Verificare che l'avviso e la scheda mostrino l'ultimo backup riuscito aggiornato; controllare in Gestione → Registro attività la voce `backup.scarica`. Aprire lo ZIP e verificare: presenza di `manifest.json`, `data.ndjson` e cartella `files/`; nel manifest `format: "pedale-bellariese-backup"`, versione supportata, `project_id` di A (se usato), conteggi per collezione e totale documenti coerenti con A, `data.errors` vuoto, `files.configured: true`, elenco/chiavi e numero/dimensione file coerenti con il bucket A, elenchi included/excluded. Aprire `data.ndjson` e verificare righe `meta`, `row`, `end`, assenza dei campi interni `_`, e che in `settings/system` (e negli eventuali campi sensibili) i segreti siano sostituiti dal segnaposto `[rimosso nell'export]` e non compaiano in chiaro. Verificare che i fixture sintetici e i file `media/`/`documents/` siano presenti nello ZIP.
- **Risultato atteso**: ZIP scaricato correttamente; manifest valido e coerente con A; nessun errore di collezione; tutti i documenti sintetici e i file previsti presenti; segreti oscurati con segnaposto; `last_backup_at`, `last_backup_source: "manuale"`, `last_backup_status: "ok"` aggiornati; audit `backup.scarica` presente.
- **Risultato osservato**: non eseguito — mancano ambiente QA e dati fixture.
- **Evidenza non sensibile**: da registrare (nome file, dimensione, conteggi del manifest, elenco chiavi file sintetiche, presenza del segnaposto; nessun contenuto personale o segreto).
- **Esito**: `BLOCCATO`.
- **Problema residuo**: backup manuale reale su A non eseguito; verifica segreti e integrità ZIP non effettuata.

### QA-BR-03 — Backup pianificato, ritenzione ultimi 7 e download dell'ultimo

- **Prerequisiti**: QA-BR-02 (almeno un backup valido di A); amministratore A con `settings.manage`; bucket A scrivibile; possibilità di modificare in QA il valore `settings/system.last_backup_attempt_at` (tramite console Supabase A) o di attendere la finestra di pianificazione.
- **Passaggi**: in A impostare in Impostazioni → Backup la frequenza `daily` e salvare. Nel bucket A creare/duplicare 7 archivi sintetici precedenti in `backups/` con nomi conformi `backup-YYYYMMDDTHHMMSSZ.zip` (copie dello ZIP QA-BR-02 con date passate). Impostare in `settings/system` di A `last_backup_attempt_at` a una data oltre 24 ore fa (solo QA). Eseguire Impostazioni → Sistema → «Esegui ciclo ora» e verificare l'esito del backup pianificato. Controllare il bucket A in `backups/`: deve esserci il nuovo archivio e devono restare in totale i 7 più recenti; verificare `last_backup_key` in `settings/system`, la voce `backup.pianificato` nel registro attività e scaricare l'ultimo pianificato con «Scarica ultimo backup pianificato» (`GET /api/backup?ultimo=1`), controllando che sia lo ZIP nuovo e valido. Riportare la pianificazione a `off` se non serve tenerla attiva. (Controllo facoltativo: con archivio S3 non configurato su un'istanza QA, il ciclo deve registrare `last_backup_status: "errore"` e `backup.errore` senza salvare un archivio.)
- **Risultato atteso**: il ciclo crea il backup pianificato in `backups/`, conserva solo i 7 archivi più recenti (i più vecchi vengono rimossi), aggiorna `last_backup_key` e scrive `backup.pianificato`; il download dell'ultimo pianificato restituisce lo ZIP nuovo valido e integro; nessun errore in condizioni normali.
- **Risultato osservato**: non eseguito — mancano ambiente QA e bucket A.
- **Evidenza non sensibile**: da registrare (elenco nomi archivi prima/dopo, numero totale 7, nome del nuovo `last_backup_key`, voce di audit, esito download; nessun contenuto di dati reali).
- **Esito**: `BLOCCATO`.
- **Problema residuo**: pianificazione, retention e download dell'ultimo non verificati dal vivo.

### QA-BR-04 — Ripristino completo su B e confronto con A

- **Prerequisiti**: QA-BR-01, QA-BR-02; fixture sentinella di B del §2 presenti; ZIP di backup A scaricato; amministratore B autenticato e con `settings.manage`; bucket B configurato e con i propri segreti; nessuna scrittura su A durante il ripristino.
- **Passaggi**:
  1. Annotare lo stato iniziale di B: amministratore funzionante, nome club «QA Destinazione», eventuale documento e file sentinella di B, esito di un controllo dei segreti di B (per esempio `POST /api/cron/run` o «Esegui ciclo ora» con i segreti di B e verifica di una sottoscrizione/webhook; non copiare i segreti nel documento).
  2. In B aprire Gestione → Impostazioni → Backup → «Ripristino guidato da backup», selezionare lo ZIP di A: verificare l'anteprima nel browser (data, progetto A, conteggi, file) senza errori. Scegliere **Dati database Supabase** e **File del bucket**, scrivere `RIPRISTINA` e premere «Ripristina dal backup».
  3. Verificare l'esito mostrato: numero documenti ripristinati in collezioni, numero file caricati/saltati/falliti, eventuali avvisi. Controllare il Registro attività di B per `backup.ripristino`.
  4. Confrontare i dati di B con A e con il manifest: conteggi per collezione uguali a quelli del backup per le collezioni del club; almeno tutti i fixture sintetici (soci, certificati/documenti, evento, news, iscrizione, ruolo) presenti in B con stessi valori; `settings/site` di B ora ha il valore di A; nessun documento sentinella di B eliminato; verifica del comportamento su un documento modificato dopo un ripristino (vedi QA-BR-05).
  5. Confrontare i file: nel bucket B tutte le chiavi `media/` e `documents/` presenti nel backup esistono con dimensione e contenuto/hash coerenti con A; i file sentinella di B restano; eventuali chiavi non valide sono saltate e segnalate. Se possibile verificare che un media ripristinato sia servito da `/api/media` e che un documento privato sia scaricabile con i permessi corretti (se il fixture non ha un account socio in B, verificare dalla scheda socio lato staff).
  6. Verificare i segreti di B dopo il ripristino: cron/webhook di B continuano a funzionare con i segreti di B; i segnaposto oscurati non compaiono come valori reali; controllare in particolare la coppia VAPID (§1.2 punto 1) e annotare se chiave pubblica e privata sono rimaste coerenti o se il ripristino le ha mescolate.
  7. Verificare l'invalidazione della cache dei contenuti: le pagine pubbliche di B riflettono il contenuto ripristinato senza attendere il TTL; verificare la scheda Messa in esercizio e l'health di B.
- **Risultato atteso**: ripristino completato con 0 file falliti e avvisi solo per elementi volutamente estranei; dati e file di B coincidono con l'origine A per documenti e oggetti previsti; i documenti e i file sentinella di B restano; i segreti di B sono preservati e funzionanti; la coppia VAPID resta coerente; le pagine e l'health di B sono operative; audit `backup.ripristino` presente; nessun dato di produzione coinvolto.
- **Risultato osservato**: non eseguito — manca la seconda installazione QA e il backup di A.
- **Evidenza non sensibile**: da registrare (conteggi documenti/file, elenco chiavi sintetiche e hash/dimensioni, esito confronto sentinelle, esito funzionale cron/VAPID, voce audit; nessun valore segreto né dato reale).
- **Esito**: `BLOCCATO`.
- **Problema residuo**: ripristino completo su seconda installazione non eseguito; i punti §1.2 (in particolare VAPID e accesso Auth in B) vanno verificati dal vivo.

### QA-BR-05 — Ripristino selettivo, validazioni e casi limite

- **Prerequisiti**: QA-BR-04 completato; amministratore B; ZIP di A; possibilità di preparare in QA uno ZIP alterato con una tabella o riga sconosciuta e uno con manifest mancante; accesso alla console Supabase/bucket B.
- **Passaggi**:
  1. In B modificare un dato ripristinato (per esempio il nome club in Impostazioni → Sito) e creare un nuovo documento sentinella solo in B; eseguire un secondo ripristino dei soli dati: verificare che il dato modificato torni al valore del backup, che il documento sentinella creato dopo resti e che i file non vengano toccati.
  2. Eseguire un ripristino dei soli file su B con un file sentinella presente: verificare che i file del backup vengano sovrascritti con la stessa chiave, che il sentinella resti e che i dati database Supabase non cambino.
  3. Provare le validazioni dell'API/wizard: conferma diversa da `RIPRISTINA` → 400; nessuna scelta tra dati e file → 400; ZIP non valido o senza `manifest.json` → 400 con messaggio chiaro; file oltre 120 MB (se preparabile in QA) → 400; senza sessione → 401; utente senza `settings.manage` → 403 (se disponibile un secondo account).
  4. Con uno ZIP modificato in QA contenente una collezione sconosciuta, una riga senza id e un file con chiave non valida: verificare che il ripristino salti questi elementi, mostri gli avvisi e completi i conteggi; verificare che gli errori non blocchino gli elementi validi.
  5. Controllare che il ripristino di un backup con placeholder in `settings/system` lasci i segreti correnti di B e rimuova i placeholder rimasti senza valore corrispondente.
- **Risultato atteso**: il ripristino selettivo modifica solo la parte scelta; il secondo ripristino sovrascrive i documenti con lo stesso id ma conserva quelli assenti; le validazioni rispondono con gli stati e i messaggi previsti; gli elementi sconosciuti vengono saltati con avvisi e i conteggi tornano; i segreti di B restano quelli correnti.
- **Risultato osservato**: non eseguito — manca l'ambiente QA e il backup di A.
- **Evidenza non sensibile**: da registrare (codici HTTP, messaggi di errore, conteggi prima/dopo, avvisi, sentinelle rimaste).
- **Esito**: `BLOCCATO`.
- **Problema residuo**: casi limite e ripristini selettivi non verificati; il comportamento su file oltre 120 MB e su fallimenti parziali dei file va provato in QA.

### QA-BR-06 — Igiene dei dati e chiusura

- **Prerequisiti**: prove QA-BR-01–QA-BR-05 eseguite o esplicitamente bloccate; accesso a A e B.
- **Passaggi**: verificare che A e B non contengano dati personali reali né siano stati toccati ambienti di produzione; che le evidenze salvate non contengano segreti, chiavi, token, URL privati o dati personali; che ZIP e copie di QA siano conservati solo nello spazio QA e rimossi o archiviati secondo la procedura del club; aggiornare il registro con data, versione, ambiente, esiti e problemi residui; riportare eventuali configurazioni di QA modificate (pianificazione backup, frequenza, dati di prova).
- **Risultato atteso**: evidenze complete e non sensibili; nessun dato reale o segreto nei documenti; ambienti A/B tracciati e riutilizzabili o ripuliti; problemi residui registrati.
- **Risultato osservato**: parziale — piano e registro presenti; nessuna prova live da ripulire è stata ancora eseguita.
- **Evidenza non sensibile**: questo documento e l'elenco delle evidenze raccolte.
- **Esito**: `BLOCCATO` (chiusura in attesa delle prove live).
- **Problema residuo**: eseguire QA-BR-01–QA-BR-05 in ambiente QA.

## 4. Registro sintetico

| ID | Caso | Esito | Risultato osservato | Problema residuo |
| --- | --- | --- | --- | --- |
| QA-BR-01 | Ambienti A/B isolati e allineati | BLOCCATO | Non eseguito | Mancano due installazioni QA con Supabase/bucket separati |
| QA-BR-02 | Backup manuale completo da A | BLOCCATO | Non eseguito | Mancano ambiente QA e fixture |
| QA-BR-03 | Backup pianificato, ritenzione 7, download ultimo | BLOCCATO | Non eseguito | Mancano ambiente QA, bucket e ciclo cron |
| QA-BR-04 | Ripristino completo su B e confronto con A | BLOCCATO | Non eseguito | Ripristino non dichiarabile riuscito senza prova registrata |
| QA-BR-05 | Ripristino selettivo, validazioni e casi limite | BLOCCATO | Non eseguito | Mancano ambiente QA e ZIP alterati di prova |
| QA-BR-06 | Igiene e chiusura | BLOCCATO | Piano e registro presenti; nessuna prova live | Eseguire QA-BR-01–QA-BR-05 |

## 5. Prossima esecuzione

Quando saranno disponibili le due installazioni QA di §1.1, eseguire le prove in ordine (QA-BR-01 → QA-BR-06), aggiornando per ciascuna risultato osservato, evidenza non sensibile, esito e problema residuo. Non segnare `PASS` né dichiarare il ripristino riuscito senza aver registrato l'evidenza del confronto dati/file; se una prova fallisce o mostra un rischio di §1.2 (per esempio la coppia VAPID), annotare il comportamento osservato e il difetto. Dopo l'esecuzione aggiornare `docs/STATUS.md` §4 e la voce in `docs/ROADMAP.md`.
