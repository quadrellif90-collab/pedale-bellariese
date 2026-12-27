# Piano di collaudo QA — ambiente isolato

**Stato al 2026-12-26**: piano preparato, **nessun test operativo eseguito** in
questa sessione perché non è disponibile un ambiente QA dedicato né le credenziali
di test. Le verifiche sotto non vanno dichiarate superate finché non vengono
eseguite e registrate con evidenza non sensibile.

## Ambiente e prerequisiti

- **Ambiente**: una copia isolata dell'app (preview QA o container Docker
  dedicato) con `APP_URL` QA, collegata a:
  - progetto **Firebase QA** separato (Authentication + Firestore + service
    account con permessi regole/indici);
  - bucket **S3 QA** privato (Supabase Storage o altro provider compatibile);
  - eventuale provider email di test (SendGrid/Brevo/Resend) o destinatario
    controllato dallo staff; per Resend serve un dominio verificato o l'indirizzo
    dell'account;
  - `BOOTSTRAP_ADMIN_EMAIL` di test per il primo amministratore.
- **Dati**: solo fixture sintetiche (es. Mario Rossi, CF sintetico valido,
  importi di prova); nessun dato personale reale, nessun pagamento reale, nessuna
  email a soci reali.
- **Cosa serve al proprietario per eseguire**: un progetto Firebase QA con
  credenziali Admin di test, un bucket S3 QA con chiavi di test, l'eventuale
  account/provider email di test, un dominio/preview QA per `APP_URL` e
  l'autorizzazione a inviare email solo a indirizzi di test. I valori segreti si
  inseriscono nelle variabili d'ambiente dell'hosting QA, mai in chat o nel
  repository.
- **Versione**: registrare commit, data/ora, ambiente e `APP_URL` (non sensibile)
  per ogni esecuzione. Evidenze: screenshot senza segreti, ID documento/richiesta
  sintetici, risposte API non sensibili.

## Casi di prova

Per ogni caso registrare: ambiente e versione, prerequisiti, passaggi, risultato
atteso, risultato osservato, evidenza non sensibile, esito e problema residuo.
Nella colonna «Esito» scrivere `Da eseguire` finché non c'è evidenza.

| ID | Area | Prerequisiti | Passaggi | Risultato atteso | Esito |
| --- | --- | --- | --- | --- | --- |
| QA-01 | Iscrizione pubblica e firma | Form attivo in Gestione → Iscrizioni; modulo pubblico `/iscrizione/<slug>`; bucket QA | Compilare anagrafica adulto, consenso obbligatorio, firma col dito; inviare; ripetere con minorenne e tutore; verificare ricevuta email (se configurata) e scheda in attesa | Compare schermata di conferma con numero richiesta `IS-<anno>-<n>`; nasce una scheda `in_attesa` con richiesta in `enrollment_submissions`, consensi in `consent_logs` con testo/versione/data/ora/IP e firma PNG in `documents/`; il minorenne richiede tutore; la richiesta compare nella coda di approvazione e nell'email di conferma | Da eseguire |
| QA-02 | Email transazionali e notifiche | Provider email di test configurato; coda `messages`/`message_deliveries`; destinatario di test | Inviare un messaggio di test da Comunicazioni e un'email di servizio (es. conferma iscrizione); controllare stato consegne e registro attività; verificare che senza chiave compaia un errore leggibile | La consegna passa da `in_coda` a `inviata` o `fallita` con errore; nessun invio duplicato; webhook apertura/click/bounce aggiornano la consegna se il provider li invia; nessun dato reale coinvolto | Da eseguire |
| QA-03 | Pagamenti parziali e completi | Socio e tesseramento sintetici con quota 100 €; permesso `payments.manage`; scheda `receipt_numbers` disponibile | Registrare acconto 40 €; verificare stato; registrare saldo 60 €; tentare un terzo pagamento; tentare importo negativo, zero e superiore al residuo; inviare due volte lo stesso modulo con `request_id`; simulare due schede concorrenti; verificare tesseramento con piano rate | 40 € → `parziale` residuo 60 €; 60 € → `pagato`; terzo pagamento rifiutato «posizione già saldata»; importi non validi rifiutati; oltre il residuo rifiutato con importo; richiesta duplicata idempotente; due concorrenti non lasciano doppio pagamento né stato incoerente; pagamento e stato aggiornati insieme o nessuno dei due | Da eseguire |
| QA-04 | Ricevute | Stessi dati QA-03; impostazioni ricevute predefinite o prefisso test | Registrare pagamenti senza numero ricevuta; registrare un numero manuale; tentare di riusare lo stesso numero manuale; verificare `receipt_numbers`, contatore e stampa da gestionale/area soci | Numeri sequenziali per anno senza duplicati; numero manuale già emesso rifiutato; documento in `receipt_numbers` coerente con `payments.receiptNo`; ricevuta stampabile con dati corretti; nessuna rinumerazione di ricevute esistenti | Da eseguire |
| QA-05 | Export e certificazione 730 | Dati sintetici con pagamenti tracciati (bonifico/POS) e non tracciati (contanti), anche minorenne con tutore; permessi export | Scaricare CSV/XLSX di soci, tesseramenti, ordini, pagamenti e certificazione 730; applicare filtri; verificare 403/401 senza permesso | Export uguali ai dati filtrati; 730 esclude i contanti, include totali e dati tutore per i minorenni; nessun dato reale; file scaricabili senza servizi esterni | Da eseguire |
| QA-06 | Backup e ripristino isolato | Due installazioni QA isolate (origine e ripristino) con Firestore/S3 di test; dati e file sintetici | Eseguire backup completo da Impostazioni (o cron); scaricare ZIP e manifest; ripristinare sulla seconda installazione con la procedura guidata; confrontare collezioni, conteggi e file; verificare segreti non sovrascritti | Manifest e NDJSON contengono i dati di test; file `media/`/`documents/` ripristinati; segreti dell'ambiente di destinazione invariati; nessun dato di produzione toccato; eventuali differenze documentate | Da eseguire |
| QA-07 | Permessi e audit | Ruoli di test con permessi personalizzati; sessione staff | Revocare un permesso a un ruolo e verificare l'accesso negato lato server; svuotare tutti i permessi di un ruolo; verificare la revoca; controllare registro attività e pagina Audit | Accesso negato dopo revoca, permesso concesso dopo riattivazione, configurazione vuota = nessun permesso; errore di lettura (se simulabile su QA) nega l'accesso; ogni modifica ruolo/pagamento/incasso è in `audit_log` | Da eseguire |
| QA-08 | Flussi operativi generali | Ambiente QA avviato; `/api/health` | Aprire home, area soci, gestionale, messa in esercizio, controllo `/api/health` e `/api/ping` | Nessun errore 500; health riporta Firestore e storage `ok`; pagine protette reindirizzano al login senza sessione | Da eseguire |

## Registro delle esecuzioni

| Data | Ambiente/versione | Casi eseguiti | Esito complessivo | Evidenze | Problemi residui |
| --- | --- | --- | --- | --- | --- |
| — | QA non disponibile | nessuno | Non eseguito | — | Servono credenziali e ambiente QA dedicati (vedi prerequisiti) |

## Note sui test automatici già disponibili

- `tests/role-permissions.test.ts`: configurazione assente, concessione, revoca,
  configurazione vuota, errore/risposta non valida.
- `tests/payment-ledger.test.ts`: parziale, saldo esatto, importi non validi,
  oltre il residuo, già saldata, piano rate, idempotenza, concorrenza logica,
  errore senza mutazioni.
- `tests/receipt-numbering.test.ts`: sequenza, collisioni, duplicati manuali,
  contatore e registro univoco.
- `tests/import-presets.test.ts`, `tests/import-excel.test.ts`,
  `tests/membership-installments.test.ts`, `tests/exports.test.ts`: import,
  rate, export.

Questi test coprono la logica pura e non sostituiscono la prova transazionale
su Firestore/emulatore né la prova operativa con credenziali QA: registrare
separatamente l'esito dell'eventuale esecuzione in QA.
