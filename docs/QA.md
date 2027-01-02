# Collaudo QA — piano e registro

Aggiornato al **2026-12-28**. Questo documento è il piano di collaudo dei flussi principali in un **ambiente QA isolato** e il registro delle esecuzioni. Regola: si registra come «Passato» solo ciò che è stato osservato con evidenza; se mancano ambiente o credenziali la prova resta «Bloccato» e nella sezione «Cosa serve» sono indicati i requisiti esatti. Non inserire segreti, chiavi, URL privati o dati personali reali.

Riferimenti: `docs/OPERATIONS.md` §1 (configurazione locale e QA), `docs/STATUS.md` §4 (verifiche manuali aperte), `docs/ROADMAP.md` §1, `docs/QA_BACKUP.md` (collaudo di backup e ripristino in ambiente isolato).

## 1. Stato del collaudo

- **Stato complessivo**: piano pronto, **esecuzione live bloccata**. Nessuna delle prove `QA-01`–`QA-12` è stata eseguita: 0 passate, 0 fallite, 12 bloccate.
- **Versione di riferimento**: commit `ddb5586` su `main` (2026-12-28), versione applicazione `1.0.0` (`package.json`).
- **Ambiente QA**: **non disponibile**. Non esiste un'istanza con progetto Supabase e bucket S3 dedicati né le credenziali di prova per entrarci.
- **Anteprima disponibile**: il build di anteprima del progetto risponde, ma **non è un ambiente QA isolato**: non è dichiarato come separato dal progetto del club, non espone l'identità di progetto/bucket e usa la configurazione pubblica predefinita. È stata usata solo per un controllo di sola lettura (§2); nessuna scrittura, registrazione, email o pagamento è stata eseguita per non toccare dati reali.
- **Verifiche automatiche di supporto**: la CI esegue `typecheck`, i test unitari Vitest e `build` (`.github/workflows/ci.yml`). I test su funzioni pure riguardano iscrizioni (`tests/enrollment-forms.test.ts`), pagamenti e residui (`tests/payment-balance.test.ts`, `tests/membership-installments.test.ts`), numerazione e unicità ricevute (`tests/receipt-numbering.test.ts`, `tests/receipt-uniqueness.test.ts`), ricevute (`tests/payment-receipt.test.ts`), export e 730 (`tests/exports.test.ts`, `tests/tax-certificate.test.ts`), email e coda (`tests/email-payload.test.ts`, `tests/queue-claim.test.ts`, `tests/communication-metrics.test.ts`). Sono copertura automatica, **non** sostituiscono le prove live di questo collaudo.

### 1.1 Cosa serve per eseguire il collaudo

| Risorsa | Requisito minimo per il QA | Stato attuale |
| --- | --- | --- |
| Ambiente applicativo QA | Istanza dell'app costruita dal commit di riferimento, su URL HTTPS pubblico dedicato, con `APP_URL` uguale a quell'URL e variabili d'ambiente **diverse dalla produzione**. | Da provisionare; l'anteprima non è dichiarata isolata. |
| Supabase QA | Progetto Supabase dedicato (con preferenza in regione UE): Authentication email/password e database Supabase attivi; regole `supabase/migrations (RLS)` e indici `supabase/migrations (indici)` distribuiti solo su quel progetto; chiave di servizio del progetto QA; configurazione web `NEXT_PUBLIC_SUPABASE_*` del progetto QA; `SUPABASE_SECRET_KEY` del progetto QA. | Da provisionare; oggi l'app usa i default/configurazione del progetto del club. |
| Archivio file QA | Bucket S3 **privato** dedicato (endpoint, regione, bucket, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` di prova), vuoto o solo con file sintetici. | Da provisionare. |
| Email QA | Chiave di test di un provider (SendGrid o Brevo) con mittente/dominio verificato e in grado di consegnare a una **casella di prova controllata**, non a indirizzi di soci reali; `SENDGRID_FROM_EMAIL`/`RESEND_FROM_EMAIL` (e nome) allineati a Impostazioni → Email. Con Resend senza dominio verificato il mittente `onboarding@resend.dev` consegna solo all'indirizzo dell'account: per il QA va verificato il dominio o usata una casella dell'account di prova. | Da provisionare; `RESEND_API_KEY` di produzione ha dominio non verificato. |
| Primo amministratore QA | `BOOTSTRAP_ADMIN_EMAIL` impostata su un alias della casella di prova (non l'email di un amministratore reale), registrazione su `/registrati` per creare il primo admin, accesso a tutte le sezioni del gestionale. | Da creare sul progetto QA. |
| Caselle e sessioni | Una casella di posta di prova controllata (con alias per i diversi scenari), un browser per il lato pubblico senza login, sessioni separate per admin, socio QA adulto e secondo socio QA. | Disponibili come postazione di prova; indirizzi da definire. |
| Dati fixture | Soci, tesseramento, quota, modulo pubblico e pagamenti sintetici preparati secondo §3, senza dati personali di soci reali. | Da preparare dopo il provisioning QA. |
| Permessi e audit | Account QA con permessi `members.write`, `members.read`, `payments.manage`, `settings.manage`, `communications.send`, `audit.read` (l'amministratore li ha tutti); accesso a Gestione → Registro attività e, per verificare la firma, al pannello del bucket QA. | Da verificare in QA-01. |
| Cron/coda | Possibilità di usare Impostazioni → Sistema → «Esegui ciclo ora» (permesso `settings.manage`) e cron configurato o disponibile su QA. | Da verificare in QA-01. |
| Stripe (opzionale) | Non necessario per questo piano: i pagamenti del collaudo sono manuali (bonifico/POS/contanti) e non reali. Se si vuole includere Stripe servono `STRIPE_SECRET_KEY`/`STRIPE_WEBHOOK_SECRET` di test e webhook pubblico; resta coperto dalla verifica P0 Stripe di `docs/STATUS.md` §4. | Non richiesto qui. |

### 1.2 Convenzioni del registro

- **Esiti**: `PASS` (atteso = osservato con evidenza), `FAIL` (scostamento registrato con problema residuo), `BLOCCATO` (non eseguibile per ambiente/credenziali mancanti), `NON ESEGUITO` (eseguibile ma non ancora svolto). In questo aggiornamento tutte le prove sono `BLOCCATO`.
- **Evidenza non sensibile**: screenshot con dati sintetici e senza token/chiavi/indirizzi reali, identificativi dei documenti sintetici (per esempio numero richiesta `IS-…`, numero ricevuta `QA-…`), messaggi di errore o di conferma, codice HTTP, nome del file esportato, voci del registro attività. Non inserire nell'evidenza email personali reali, codici fiscali reali, chiavi, cookie o URL privati.
- **Nomi sintetici**: usare nomi come «QA Socio Adulto», «QA Socio Minore», «QA Secondo Socio», email alias della casella di prova e valori chiaramente fittizi (codice fiscale sintetico di 16 caratteri alfanumerici, per esempio `QA00000000000001`). Nessun dato di soci reali.

## 2. Controllo preliminare di sola lettura dell'anteprima (informativo, non è QA)

Eseguito il **2026-12-28** sull'anteprima FreeMilk del progetto, senza login e senza scrivere dati:

- pagine pubbliche e `/registrati` raggiungibili; il modulo di registrazione si renderizza correttamente;
- `GET /api/health`: al primo controllo, subito dopo la pubblicazione dell'anteprima, `ok: true`, `backendConfigured: true`, `storageConfigured: true`, `storageMissing: []`, `components.database: "errore"` (timeout del probe di 3 secondi durante l'avvio a freddo), `components.storage: "ok"`; al controllo successivo `components.database: "ok"`, `components.storage: "ok"`.
- Il controllo dimostra solo che il build e il backend configurato rispondono. **Non dimostra l'isolamento**: l'anteprima non dichiara quale progetto Supabase/bucket usi e non c'è evidenza che sia diversa dalla produzione. Per questo non è stata usata per registrazioni, invii o pagamenti e i casi `QA-01`–`QA-12` restano bloccati.

## 3. Dati fixture sintetici da preparare in QA

Da creare solo dopo il provisioning dell'ambiente QA e senza dati reali. Annotare gli identificativi sintetici effettivi nel registro delle evidenze.

1. **Amministratore QA**: registrazione su `/registrati` con l'alias indicato in `BOOTSTRAP_ADMIN_EMAIL`; al primo accesso verificare che in Gestione → Messa in esercizio i controlli siano coerenti con il progetto QA.
2. **Impostazioni QA**: in Impostazioni → Email impostare mittente e reply-to di prova allineati alle variabili d'ambiente; in Impostazioni → Numerazione ricevute impostare prefisso `QA-`, numero iniziale `1` e azzeramento annuale attivo (così le ricevute di prova sono riconoscibili); verificare la stagione attiva.
3. **QA Socio Adulto**: registrazione su `/registrati` con un alias della casella di prova; approvazione della scheda dalla segreteria (stato `attivo`); tipo di tesseramento QA con quota di **100,00 €** e tesseramento attivo per la stagione corrente. Il pagamento parziale di 40,00 € e il saldo di 60,00 € sono eseguiti nelle prove.
4. **QA Secondo Socio**: seconda registrazione con un altro alias, approvata `attivo` senza pagamenti; serve per verificare che non possa vedere le ricevute del primo socio.
5. **QA Socio Minore**: dati sintetici di minorenne (data di nascita che dia meno di 18 anni alla data del collaudo), tutore con nome, codice fiscale sintetico, telefono ed email di prova, consensi e firma. Viene creato dalla prova `QA-03` tramite il modulo pubblico e poi approvato dalla segreteria; serve anche per la certificazione 730 con i dati del tutore.
6. **Modulo pubblico QA**: titolo riconoscibile (per esempio «QA Iscrizione — non pubblicare»), slug univoco, stagione attiva, almeno due consensi con testo e versione (uno obbligatorio, uno facoltativo), almeno un campo personalizzato (per esempio una scelta singola obbligatoria con opzioni sintetiche) e modulo attivo. Il link pubblico va aperto in una sessione senza login.
7. **Tesseramento e pagamento del minore**: dopo l'approvazione del QA Socio Minore, creare un tesseramento QA con quota di **30,00 €** e registrare un pagamento tracciabile (bonifico) di 30,00 € per verificare la certificazione 730 con il tutore.
8. **Pagamenti del QA Socio Adulto**: quota 100,00 €; pagamento parziale di 40,00 € con metodo `bonifico` e riferimento sintetico; saldo di 60,00 € con metodo `contanti` (volutamente non tracciabile per il 730). Le date sono quelle del giorno del collaudo.

## 4. Casi di prova

Ogni caso riporta ambiente e versione, prerequisiti, passaggi, risultato atteso, risultato osservato, evidenza, esito e problema residuo. Per tutte le prove l'ambiente è **QA isolato non ancora disponibile** (vedi §1.1) e la versione di riferimento è **commit `ddb5586` / app `1.0.0`** del 2026-12-28.

### QA-01 — Ambiente QA isolato e pronto

- **Prerequisiti**: risorse di §1.1 provisionate; URL QA e credenziali dell'amministratore QA disponibili.
- **Passaggi**: aprire `GET {APP_URL_QA}/api/health`; verificare i campi `backendConfigured`, `storageConfigured`, `storageMissing`, `components.database`, `components.storage`. Accedere come amministratore QA, aprire Gestione → Messa in esercizio → «Esegui verifica» e controllare collezioni, regole/indici, bucket, amministratori, soci. Aprire Gestione → Soci, Pagamenti, Comunicazioni, Registro attività e verificare che contengano solo dati sintetici. Controllare che i link generati (per esempio il link pubblico di un modulo) puntino all'URL QA e non a un altro ambiente.
- **Risultato atteso**: `/api/health` risponde 200 con `ok: true`, `backendConfigured: true`, `storageConfigured: true`, `storageMissing: []`, `components.database: "ok"`, `components.storage: "ok"`. La Messa in esercizio non segnala errori bloccanti e i controlli facoltativi non configurati (Telegram, Cloud Scheduler, eventuale Stripe) sono gli unici «Da fare»/«Da controllare». Le pagine mostrano solo dati sintetici e nessun dato reale del club; `APP_URL` punta all'ambiente QA. Audit e log non contengono dati di produzione.
- **Risultato osservato**: non eseguito — manca l'ambiente QA isolato. L'anteprima corrente ha dato esito parziale non conclusivo (§2): health ok, ma isolamento non dimostrato.
- **Evidenza non sensibile**: da registrare (copia dei campi di `/api/health` senza URL/segreti, conteggi sintetici della Messa in esercizio, screenshot delle pagine con dati fittizi).
- **Esito**: `BLOCCATO`.
- **Problema residuo**: manca un'istanza QA con progetto Supabase e bucket S3 separati e credenziali di prova; l'anteprima non è dichiarata isolata.

### QA-02 — Creazione del modulo di iscrizione pubblica

- **Prerequisiti**: QA-01; amministratore QA autenticato; stagione attiva presente.
- **Passaggi**: Gestione → Iscrizioni → «Nuovo modulo». Inserire titolo «QA Iscrizione — non pubblicare», descrizione sintetica, stagione attiva, slug univoco; aggiungere due consensi con testo e versione (uno obbligatorio, uno facoltativo); aggiungere un campo personalizzato (per esempio scelta singola obbligatoria con opzioni `Sì`/`No` o `S`/`M`/`L`); lasciare il modulo attivo e salvare. Verificare l'avviso «Modulo salvato.» e il link pubblico `/iscrizione/<slug>`; aprire il link in una sessione senza login. Disattivare temporaneamente il modulo e verificare che il link mostri «Iscrizioni chiuse», poi riattivarlo. Controllare la voce `iscrizione.modulo-salva` nel Registro attività.
- **Risultato atteso**: il modulo viene salvato con slug univoco (eventuali duplicati ricevono suffisso); compaiono il link pubblico e i conteggi di consensi/campi. La pagina pubblica mostra titolo, descrizione, sezione Anagrafica, sezione Tutore (con messaggio che si attiva per i minori), i campi personalizzati, i consensi con versione e il riquadro firma; non richiede login. Con il modulo disattivato compare «Iscrizioni chiuse» e non è possibile inviare. L'audit registra la creazione.
- **Risultato osservato**: non eseguito — manca l'ambiente QA isolato.
- **Evidenza non sensibile**: da registrare (screenshot del modulo pubblico senza dati personali, slug sintetico, voce di audit).
- **Esito**: `BLOCCATO`.
- **Problema residuo**: ambiente QA da provisionare; nessun test del modulo è stato eseguito.

### QA-03 — Invio iscrizione pubblica con consensi, tutore e firma

- **Prerequisiti**: QA-02; casella di prova controllata; bucket QA disponibile; nessun socio QA con gli stessi codice fiscale/email; browser/sessione senza login.
- **Passaggi**:
  1. Aprire il link pubblico del modulo senza essere autenticati. Provare a inviare senza compilare i campi obbligatori e senza firma: verificare i messaggi di validazione (firma mancante, consenso obbligatorio, campo personalizzato obbligatorio, codice fiscale non di 16 caratteri).
  2. Compilare con i dati sintetici del QA Socio Minore: nome, cognome, codice fiscale sintetico di 16 caratteri, data di nascita di un minorenne (deve comparire la sezione Tutore), email alias della casella di prova, tutore con nome, codice fiscale sintetico, telefono ed email, contatto di emergenza, campo personalizzato, consenso obbligatorio (e facoltativo se previsto).
  3. Firmare nel riquadro «Firma qui con il dito» con dito o mouse; verificare «Firma inserita.»; provare «Cancella firma» e firmare di nuovo. Premere «Invia iscrizione».
- **Risultato atteso**: redirect a `/iscrizione/<slug>?inviata=IS-<anno>-<progressivo>` con pagina «Iscrizione inviata.» e numero di richiesta visibile; nessun errore. In Gestione → Iscrizioni la richiesta compare con numero `IS-…`, stato `in_attesa`, badge «Minorenne», email, data/ora, IP, risposte ai campi personalizzati, consensi accettati con versione e nome del file firma nello spazio privato `documents/`; in Gestione → Soci compare il socio in stato `in_attesa` con origine «modulo-iscrizione», dati del tutore e numero richiesta. Nel bucket QA esiste il file `documents/firma-iscrizione-IS-….png` (PNG valido, non pubblico). Un secondo invio con lo stesso codice fiscale o la stessa email viene rifiutato con «Esiste già un socio o una richiesta con questo codice fiscale/email» senza duplicare righe o file. Nel Registro attività compare `iscrizione.richiesta` con l'id sintetico della richiesta.
- **Risultato osservato**: non eseguito — manca l'ambiente QA isolato e la casella/bucket di prova.
- **Evidenza non sensibile**: da registrare (numero richiesta sintetico, screenshot della conferma e dello stato `in_attesa`, elenco consensi/campi, nome del file firma; nessun dato personale reale).
- **Esito**: `BLOCCATO`.
- **Problema residuo**: mancano ambiente QA, casella di posta di prova e bucket S3 QA; validazione live di firma/consensi non eseguita.

### QA-04 — Email transazionali

- **Prerequisiti**: QA-01; provider email di prova configurato con mittente verificato e casella di prova controllata; `APP_URL` QA; modulo QA-03 inviato; account QA Adulto creato con un alias della casella di prova.
- **Passaggi**:
  1. Verificare in Gestione → Comunicazioni che il riquadro Email indichi «API key presente» e che il mittente in Impostazioni → Email coincida con quello configurato. Compilare titolo e testo di prova, indicare in «Email per il test» la casella di prova e premere «Invia test a me».
  2. Controllare nella casella di prova l'arrivo dell'email `[TEST] …` e che il mittente sia quello atteso. Nella pagina deve comparire «Email di prova inviata al tuo indirizzo.».
  3. Controllare la casella per l'email di conferma dell'iscrizione `QA-03`: oggetto coerente con «Iscrizione <club>: richiesta IS-… ricevuta», corpo con il numero richiesta, mittente QA. In Gestione → Comunicazioni → Comunicazioni inviate devono comparire la comunicazione `Richiesta di iscrizione ricevuta – IS-…`, categoria `servizio`, canale `email` e stato/delivery `inviati` (nessuna voce in «Consegne da controllare»).
  4. Verificare l'email di verifica ricevuta alla creazione dell'account QA Adulto (link `/verifica-email` con dominio QA) e/o richiedere «Password dimenticata» da `/recupera-password` per l'alias QA Adulto: l'email deve contenere un link `/reimposta-password` con dominio QA; usare il link per impostare una nuova password di prova e verificare che il login funzioni.
- **Risultato atteso**: tutte le email arrivano solo alla casella di prova controllata (nessun destinatario reale), con mittente e oggetto corretti; i link usano `APP_URL` QA e non altri domini; il test e la conferma sono registrati come inviati; il reset password funziona e la vecchia password non è più valida. Nessun errore in «Consegne da controllare» per le comunicazioni di prova.
- **Risultato osservato**: non eseguito — manca l'ambiente QA e il provider email di prova.
- **Evidenza non sensibile**: da registrare (oggetti delle email, numero richiesta sintetico, stato della comunicazione; screenshot con indirizzi/token oscurati).
- **Esito**: `BLOCCATO`.
- **Problema residuo**: manca un provider email di test con dominio/mittente verificato e una casella di prova; l'invio reale non è verificato.

### QA-05 — Notifiche interne e coda di invio

- **Prerequisiti**: QA-01; QA Socio Adulto con account collegato e stato `attivo`; amministratore QA con `communications.send` e `settings.manage`; cron QA disponibile o «Esegui ciclo ora».
- **Passaggi**:
  1. Da Gestione → Comunicazioni creare una comunicazione con titolo «QA Avviso interno», testo sintetico, categoria «Di servizio» o «Informativa», destinatari «Soci» con stato «Solo soci attivi» (filtro nessuno), canale solo «Centro notifiche interno». Premere «Invia ora».
  2. Verificare l'avviso di esito e la riga in «Comunicazioni inviate»: stato `inviata`, consegne inviate/totali con almeno la consegna del QA Socio Adulto e nessuna fallita. Se la coda non è stata elaborata subito, eseguire Impostazioni → Sistema → «Esegui ciclo ora» e ricontrollare (deve elaborare fino a 60 consegne).
  3. Accedere come QA Socio Adulto in una sessione separata; aprire Area soci → Comunicazioni (centro notifiche) e verificare la notifica «QA Avviso interno» con badge «Nuova»; aprire Area soci → Panoramica e verificare l'incremento di «Notifiche non lette». Premere «Segna tutte come lette».
  4. Verificare nel Registro attività la voce `comunicazione.invia` e l'assenza di errori in «Consegne da controllare».
- **Risultato atteso**: la comunicazione viene creata e accodata; la coda la consegna al QA Socio Adulto senza duplicati; la notifica è visibile nel centro notifiche e nella panoramica come non letta, poi risulta letta dopo «Segna tutte come lette»; nessuna consegna fallita e l'audit riporta l'invio.
- **Risultato osservato**: non eseguito — manca l'ambiente QA.
- **Evidenza non sensibile**: da registrare (screenshot della comunicazione inviata e della notifica, titolo sintetico, stato della consegna, voce di audit).
- **Esito**: `BLOCCATO`.
- **Problema residuo**: ambiente QA e account socio di prova da provisionare; coda e notifiche non verificate dal vivo.

### QA-06 — Pagamento parziale della quota e numerazione automatica della ricevuta

- **Prerequisiti**: QA-01; QA Socio Adulto `attivo` con tesseramento di 100,00 € e pagamento in stato `da_pagare`; numerazione ricevute QA con prefisso `QA-`, numero iniziale `1`, azzeramento annuale attivo; amministratore con `payments.manage`.
- **Passaggi**: Gestione → Tesseramenti → individuare il tesseramento del QA Socio Adulto → «Incassa». Inserire importo `40,00`, metodo `Bonifico`, data del giorno, lasciare vuoto il campo Ricevuta, riferimento `QA-BONIFICO-01`; premere «Registra incasso». Controllare l'esito e la riga del tesseramento; aprire Gestione → Pagamenti e filtrare per anno corrente e causale Quota tesseramento; aprire la ricevuta generata dal pulsante «Ricevuta». Controllare il Registro attività.
- **Risultato atteso**: avviso «Pagamento registrato e stato aggiornato.»; il tesseramento passa a pagamento `Parziale` con residuo 60,00 €; in Pagamenti compare **un solo** pagamento di 40,00 € con metodo `bonifico`, riferimento `QA-BONIFICO-01` e numero ricevuta `QA-<anno>-0001`; il saldo non è ancora `pagato`; la ricevuta mostra i dati corretti; nel registro attività compaiono `pagamento.registra` e `pagamento.ricevuta-numero` (numero assegnato automaticamente).
- **Risultato osservato**: non eseguito — manca l'ambiente QA.
- **Evidenza non sensibile**: da registrare (numero ricevuta `QA-…`, importo, stato parziale, voci di audit; screenshot senza dati reali).
- **Esito**: `BLOCCATO`.
- **Problema residuo**: ambiente QA e fixture di quota/pagamento da preparare; incasso reale atomico non verificato dal vivo.

### QA-07 — Doppio invio idempotente dello stesso pagamento

- **Prerequisiti**: QA-06 completato (pagamento parziale di 40,00 € già registrato, ricevuta `QA-<anno>-0001`); stesso modulo del tesseramento del QA Socio Adulto; accesso alla rete/strumenti del browser per verificare che il campo nascosto `payment_request_id` sia identico nelle due richieste.
- **Passaggi**: aprire il modulo «Incassa» del tesseramento QA Adulto e compilare importo `40,00`, metodo `Bonifico`, riferimento `QA-BONIFICO-01`; prima di inviare annotare il valore di `payment_request_id` generato dalla pagina. Inviare due volte la stessa richiesta: doppio clic rapido su «Registra incasso» oppure, dopo il primo invio, tornare indietro senza ricaricare e inviare di nuovo lo stesso modulo (stesso `payment_request_id`). Verificare in Pagamenti, nella scheda del tesseramento e nel Registro attività.
- **Risultato atteso**: entrambe le richieste terminano senza errore bloccante, ma viene registrato **un solo** pagamento di 40,00 €, **una sola** ricevuta `QA-<anno>-0001` e **una sola** voce `pagamento.registra` per quel pagamento; lo stato del tesseramento e il residuo (60,00 €) restano invariati dopo il secondo invio. Nessun numero ricevuta aggiuntivo viene consumato.
- **Risultato osservato**: non eseguito — manca l'ambiente QA.
- **Evidenza non sensibile**: da registrare (valore sintetico di `payment_request_id`, numero di pagamenti/ricevute e voci di audit prima e dopo il doppio invio).
- **Esito**: `BLOCCATO`.
- **Problema residuo**: non verificata dal vivo l'idempotenza con doppio invio reale; resta coperta dai test unitari di `payment-balance`.

### QA-08 — Saldo della quota, controlli importo e stato pagato

- **Prerequisiti**: QA-06 e QA-07 completati; tesseramento QA Adulto con residuo 60,00 €; pagamento parziale di 40,00 € e ricevuta `QA-<anno>-0001`.
- **Passaggi**:
  1. Nel modulo «Incassa» del tesseramento QA Adulto provare un importo superiore al residuo (per esempio `70,00`), metodo `Contanti`, e inviare: verificare il messaggio «L'importo supera il residuo da incassare (60,00 €).» e che non venga creato alcun pagamento né consumo di ricevuta.
  2. Inserire l'importo esatto del residuo `60,00`, metodo `Contanti`, data del giorno, riferimento `QA-CONTANTI-01`, ricevuta vuota e inviare.
  3. Verificare lo stato del tesseramento, il numero ricevuta assegnato e il registro attività; provare quindi un nuovo incasso sullo stesso tesseramento e verificare l'errore «Questa quota risulta già saldata.».
- **Risultato atteso**: l'importo in eccesso viene rifiutato con il residuo indicato e nessun effetto sui dati; il saldo di 60,00 € viene registrato con ricevuta `QA-<anno>-0002`; il tesseramento mostra pagamento `Pagato` (data, metodo `contanti`, numero ricevuta); un eventuale nuovo incasso viene rifiutato senza nuovi pagamenti; l'audit registra il secondo pagamento e la seconda ricevuta automatica; restano esattamente due pagamenti per il QA Socio Adulto (40,00 € bonifico + 60,00 € contanti).
- **Risultato osservato**: non eseguito — manca l'ambiente QA.
- **Evidenza non sensibile**: da registrare (messaggio di errore, stato `Pagato`, numeri ricevuta `QA-…`, conteggio pagamenti, voci di audit).
- **Esito**: `BLOCCATO`.
- **Problema residuo**: verifica live di saldo e validazioni importo non eseguita.

### QA-09 — Emissione, consultazione e stampa delle ricevute

- **Prerequisiti**: QA-06 e QA-08 completati; due pagamenti del QA Socio Adulto (`QA-<anno>-0001` e `QA-<anno>-0002`); QA Secondo Socio con account collegato; amministratore con `payments.manage`.
- **Passaggi**:
  1. Da Gestione → Pagamenti aprire la ricevuta di ciascun pagamento con «Ricevuta»; verificare intestazione del club, numero ricevuta, data, socio, codice fiscale, causale, importo, metodo, riferimento, firma e nota «Documento non fiscale». Aprire la finestra di stampa del browser e verificare che pulsanti e menu siano nascosti e il foglio sia A4 verticale; salvare una copia PDF di prova se necessario.
  2. Accedere come QA Socio Adulto → Area soci → Tesseramento: nell'elenco «Pagamenti registrati» devono comparire i due pagamenti con il pulsante «Ricevuta»; aprire la ricevuta e confrontarla con quella del gestionale (stessi dati, incluso il numero).
  3. Accedere come QA Secondo Socio e aprire l'URL `/area/ricevute/<id-pagamento-del-primo-socio>`: deve rispondere 404/«non trovata». Accedere come QA Socio Adulto e aprire un id inesistente: 404.
  4. Verificare nel Registro attività eventuali voci di download/accesso e che i numeri delle ricevute siano unici e progressivi.
- **Risultato atteso**: entrambe le ricevute sono consultabili dallo staff e dal socio proprietario con dati corretti e numero progressivo unico; il socio non proprietario non può vedere la ricevuta altrui (404); la stampa nasconde i comandi e produce un foglio A4 leggibile con la nota «Documento non fiscale». Nessun dato reale compare nelle ricevute di prova.
- **Risultato osservato**: non eseguito — manca l'ambiente QA.
- **Evidenza non sensibile**: da registrare (screenshot/PDF delle ricevute con dati sintetici, numeri `QA-…`, esito 404 del secondo socio, anteprima di stampa).
- **Esito**: `BLOCCATO`.
- **Problema residuo**: consultazione e stampa live non verificate; l'accesso del socio non proprietario va provato con due account QA reali.

### QA-10 — Export dei pagamenti

- **Prerequisiti**: QA-06, QA-08 e QA-09 completati; pagamenti QA Adulto presenti (40,00 € bonifico e 60,00 € contanti); amministratore con `payments.manage`.
- **Passaggi**:
  1. In Gestione → Pagamenti filtrare per anno corrente, causale «Quota tesseramento» e, facoltativamente, ricerca del nome sintetico «QA Socio Adulto»; annotare il numero di righe mostrate.
  2. Scaricare CSV e XLSX con i pulsanti della pagina; aprire i file e confrontare colonne e righe con l'elenco filtrato. Colonne attese: `Data`, `Socio`, `Causale`, `Importo`, `Metodo`, `Numero ricevuta`.
  3. Impostare il filtro metodo `bonifico` e ripetere il download: il file deve contenere solo le righe filtrate. Verificare anche che il filtro senza risultati produca un file vuoto/coerente e riportare il filtro a «Tutti».
  4. Controllare che i file non contengano pagamenti di altri soci o dati di produzione.
- **Risultato atteso**: pagina ed export mostrano le stesse righe per gli stessi filtri; il CSV ha intestazioni leggibili e importi formattati in modo coerente; l'XLSX si apre con le stesse colonne/righe; i numeri delle ricevute corrispondono a quelli mostrati; nessun dato estraneo al QA.
- **Risultato osservato**: non eseguito — manca l'ambiente QA.
- **Evidenza non sensibile**: da registrare (nomi dei file scaricati, conteggio righe, estratto con dati sintetici).
- **Esito**: `BLOCCATO`.
- **Problema residuo**: export live non verificati dopo le ultime modifiche; manca l'ambiente QA.

### QA-11 — Certificazione 730 e export

- **Prerequisiti**: QA-01; QA Socio Adulto con pagamento tracciabile di 40,00 € (`bonifico`) e pagamento non tracciabile di 60,00 € (`contanti`); QA Socio Minore approvato con tutore e pagamento tracciabile di 30,00 € (`bonifico`) preparato secondo §3; amministratore con `payments.manage`.
- **Passaggi**:
  1. Aprire Gestione → Pagamenti → Certificazione 730, selezionare l'anno dei pagamenti QA e premere «Mostra».
  2. Verificare che compaiano i blocchi dei soci con pagamenti tracciati: per il QA Socio Adulto solo il pagamento di 40,00 € (bonifico), con importo e numero ricevuta corretti e totale 40,00 €; il pagamento di 60,00 € in contanti **non** deve comparire. Per il QA Socio Minore devono comparire i dati del tutore e del codice fiscale del tutore, il pagamento di 30,00 € e il totale 30,00 €.
  3. Verificare la presenza di un foglio A4 per socio, dell'intestazione del club, dell'anno, della nota «Documento riepilogativo per la dichiarazione dei redditi, non sostitutivo della ricevuta» e che la stampa nasconda menu/pulsanti.
  4. Scaricare CSV e XLSX della certificazione e verificare che contengano le stesse righe tracciate, con le colonne previste (Socio, Codice fiscale, Tutore, Codice fiscale tutore, Data, Ricevuta, Causale, Importo, Metodo) e i dati del tutore solo per il minorenne.
- **Risultato atteso**: la pagina e gli export includono solo i pagamenti tracciati dell'anno selezionato, con totali per socio corretti; il contante è escluso; il minorenne riporta tutore e codice fiscale del tutore; la stampa è pulita e i file CSV/XLSX corrispondono alla pagina; nessun dato reale.
- **Risultato osservato**: non eseguito — manca l'ambiente QA e il QA Socio Minore con pagamento tracciabile.
- **Evidenza non sensibile**: da registrare (screenshot/PDF della certificazione con dati sintetici, nomi file, ricevute `QA-…` coinvolte).
- **Esito**: `BLOCCATO`.
- **Problema residuo**: certificazione e export live non verificati; serve il fixture del minorenne con tutore e pagamento tracciabile.

### QA-12 — Igiene dei dati e chiusura del collaudo

- **Prerequisiti**: tutte le prove precedenti eseguite o esplicitamente bloccate; accesso all'ambiente QA e al bucket QA.
- **Passaggi**: verificare che in QA non siano presenti dati personali reali né pagamenti o email reali; controllare che i nomi e gli importi dei fixture siano riconoscibili come QA; verificare che le evidenze salvate non contengano chiavi, token, URL privati o indirizzi reali; annotare nel registro data, versione, ambiente, esito e problemi residui di ogni prova; se si vuole ripartire da zero, ricreare progetto Supabase/bucket QA oppure rimuovere i soli dati sintetici secondo la procedura concordata.
- **Risultato atteso**: il registro è completo per tutte le prove; nessun dato reale o segreto nelle evidenze; eventuali problemi residui sono registrati con impatto e proprietario; l'ambiente QA resta riutilizzabile o viene ripulito senza toccare la produzione.
- **Risultato osservato**: parziale — il piano e il registro sono presenti; nessuna prova live da ripulire è stata ancora eseguita.
- **Evidenza non sensibile**: il presente documento e l'elenco delle evidenze raccolte.
- **Esito**: `BLOCCATO` (chiusura delle prove live in attesa di ambiente).
- **Problema residuo**: manca l'esecuzione delle prove `QA-01`–`QA-11` in ambiente QA.

## 5. Registro sintetico

| ID | Area | Esito | Risultato osservato | Problema residuo |
| --- | --- | --- | --- | --- |
| QA-01 | Ambiente QA | BLOCCATO | Non eseguito; anteprima non isolata (§2) | Manca ambiente QA con Supabase/bucket dedicati |
| QA-02 | Modulo iscrizione | BLOCCATO | Non eseguito | Manca ambiente QA |
| QA-03 | Iscrizione, firma, tutore | BLOCCATO | Non eseguito | Manca ambiente QA, casella e bucket di prova |
| QA-04 | Email transazionali | BLOCCATO | Non eseguito | Manca provider email di test e casella controllata |
| QA-05 | Notifiche e coda | BLOCCATO | Non eseguito | Manca ambiente QA e account socio di prova |
| QA-06 | Pagamento parziale e ricevuta | BLOCCATO | Non eseguito | Manca ambiente QA e fixture quota |
| QA-07 | Idempotenza doppio invio | BLOCCATO | Non eseguito | Manca ambiente QA |
| QA-08 | Saldo e controlli importo | BLOCCATO | Non eseguito | Manca ambiente QA |
| QA-09 | Ricevute e stampa | BLOCCATO | Non eseguito | Manca ambiente QA e secondo socio di prova |
| QA-10 | Export pagamenti | BLOCCATO | Non eseguito | Manca ambiente QA |
| QA-11 | Certificazione 730 | BLOCCATO | Non eseguito | Manca ambiente QA e fixture minorenne |
| QA-12 | Pulizia e chiusura | BLOCCATO | Piano e registro presenti; nessuna prova live | Eseguire QA-01–QA-11 in QA |

## 6. Prossima esecuzione

Quando l'ambiente QA di §1.1 è disponibile, eseguire le prove in ordine (QA-01, QA-02, QA-03, QA-04, QA-05, QA-06, QA-07, QA-08, QA-09, QA-10, QA-11, QA-12), aggiornando per ciascuna il risultato osservato, l'evidenza non sensibile, l'esito e il problema residuo. Non cambiare un esito in `PASS` senza aver registrato l'evidenza; se una prova fallisce, annotare il comportamento osservato e il difetto senza correggere il codice in questo documento. Dopo l'esecuzione aggiornare `docs/STATUS.md` §4 e la voce in `docs/ROADMAP.md`.
