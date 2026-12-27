# Guida del gestionale

Questa guida raccoglie le istruzioni brevi per usare il gestionale del Pedale Bellariese. È pensata per chi aiuta il club in segreteria e per chi vuole capire come funzionano iscrizioni, certificati, quote e attività. Ogni sezione indica dove trovare le funzioni nel menu Gestione e cosa controllare prima di salvare.

## Soci

La scheda socio raccoglie anagrafica, contatti, tutore, contatto di emergenza, tag, note e preferenze di comunicazione.

- **Nuovo socio**: da Gestione → Soci scegli «Nuovo socio» e compila nome, cognome, email e codice fiscale. Per import in blocco usa Gestione → Importa dati.
- **Richieste in attesa**: chi invia il modulo pubblico compare nella coda «Richieste di iscrizione in attesa» in cima all'elenco. Controlla i dati e premi «Approva e attiva».
- **Modifica scheda**: apri «Scheda» per aggiornare i dati, caricare certificati e documenti, vedere tesseramenti, pagamenti e ordini del socio.
- **Ricerca ed export**: usa i filtri per nome, email, codice fiscale o stato; «Esporta» scarica CSV, XLSX o CSV per MiaASD con gli stessi filtri. Il pulsante «Libro soci» apre il registro stampabile.

## Certificati

Il certificato medico serve per partecipare alle attività sportive ed è conservato in uno spazio privato, accessibile al socio e agli operatori autorizzati.

- **Caricamento**: il socio carica il certificato in PDF o foto dalla propria area soci. La segreteria può caricarlo anche dalla scheda socio.
- **Verifica**: in Gestione → Certificati controlla tipo, date e documento, poi approva o rifiuta con un motivo. Il socio riceve una notifica dell'esito.
- **Scadenze**: i promemoria automatici avvisano quando un certificato sta per scadere. Lo stato “scaduto/in scadenza” è calcolato dalla data di scadenza.
- **Privacy**: non rendere mai pubblico un certificato e apri i file solo dal gestionale.

## Quote

Quote, tesseramenti e pagamenti sono separati ma collegati: il tesseramento indica la stagione e il tipo di tessera, il pagamento registra l'incasso.

- **Tesseramenti**: in Gestione → Tesseramenti trovi l'elenco per stagione con tipo tessera, stato del pagamento e scadenze. Si creano dalla scheda socio o con «Rinnova per l'anno successivo».
- **Rate**: dalla scheda socio puoi dividere la quota in più rate con scadenze e importi; ogni rata si incassa e si marca come pagata.
- **Pagamenti**: in Gestione → Pagamenti registra bonifico, POS, contanti o altri metodi, con numero ricevuta automatico quando previsto. Le ricevute si stampano dalla riga del pagamento o dalla scheda socio.
- **Certificazione 730**: in Gestione → Pagamenti → «Certificazione 730» scarichi per socio i pagamenti tracciabili dell'anno, pronti per la stampa o l'export.
- **Solleciti**: dalla pagina Tesseramenti o dalla scheda socio puoi accodare un sollecito email e una notifica per le quote da saldare; lo stesso sollecito non viene ripetuto nello stesso giorno.

## Eventi

In Gestione → Eventi crei uscite, gare, riunioni ed eventi del club e gestisci le iscrizioni.

- **Nuovo evento**: compila titolo, tipo, data, luogo, quota, posti massimi, lista d'attesa, finestra iscrizioni e descrizione. Salva come bozza e pubblica solo quando i dettagli sono pronti.
- **Iscrizioni**: dalla scheda evento vedi confermati, lista d'attesa e annullati; puoi aggiornare pagamento, pettorale, note e aggiungere iscritti a mano. Le risposte ai campi personalizzati compaiono accanto all'iscritto.
- **Check-in**: il pulsante «Check-in presenze» apre la pagina operatore con ricerca per nome, cognome o codice fiscale; il QR personale del socio apre la stessa pagina con il socio già selezionato.
- **Ricorrenza e import**: dalla scheda evento puoi impostare una serie settimanale o quindicinale con occorrenze create come bozze. Da Gestione → Eventi puoi importare un file ICS esterno.
- **Stampe ed export**: dalla scheda evento hai foglio di emergenza, lista iscritti con pettorali, CSV/XLSX iscritti e presenze.

## Vestiario

In Gestione → Vestiario gestisci catalogo, campagne ordini e consegne dei capi.

- **Catalogo**: crea capi e varianti con taglia, colore, SKU e prezzo. Le giacenze si aggiornano con gli ordini e le consegne.
- **Campagne ordini**: imposta apertura e chiusura, capi disponibili, limiti per socio e informazioni di ritiro. I soci ordinano dall'area vestiario quando la campagna è aperta.
- **Ordini**: filtra per campagna e stato, registra il pagamento e passa l'ordine da ordinato a pronto per il ritiro a consegnato. Alla consegna annota chi ritira e i capi consegnati.
- **Export**: scarica CSV o XLSX degli ordini filtrati per girare il riepilogo al fornitore.

## Comunicazioni

Le comunicazioni passano dal composer del gestionale e vengono messe in coda per l'invio.

- **Nuova comunicazione**: in Gestione → Comunicazioni scrivi titolo, oggetto e testo, scegli i canali e il pubblico. Puoi salvare bozze, programmare l'invio o fare una prova su un indirizzo.
- **Pubblico**: seleziona soci per stato, certificato, quota, tag o evento, mailing list o iscritti a un modulo. I segmenti salvati riapplicano i filtri con un clic.
- **Immagini e template**: allega immagini dal composer e inseriscile nel testo Markdown; i template riutilizzabili evitano di riscrivere i messaggi ricorrenti.
- **Invii e statistiche**: la pagina delle comunicazioni mostra consegne, aperture e click registrati dal webhook del provider; Telegram e notifiche push rispettano le preferenze del socio.
- **Marketing**: le comunicazioni promozionali richiedono il consenso e includono sempre il link di disiscrizione.
