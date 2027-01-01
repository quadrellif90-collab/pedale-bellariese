# Matrice QA ruoli e lati utente (2027-01-01)

Account di prova dedicati da creare dopo taglio Supabase; nessuna prova live
dichiarata finche non eseguita dal browser. Permessi = unione dei ruoli
assegnati (piu ruoli contemporanei per socio/operatore), fail-closed su errore.

| Lato/ruolo | Deve vedere/fare | Non deve | Verifica browser |
|---|---|---|---|
| Visitatore | sito, eventi/news pubblicati, vestiario pubblico, social/sponsor | area soci, gestione, dati soci | menu/link, redirect login |
| Socio base (atleta) | area: profilo, certificati, tesseramento, ordini propri, eventi, preferenze Telegram/push | gestione, dati altrui, ruoli | wizard, ordine, certificato mancante |
| Socio attivo + vestiario | area socio + gestione vestiario/ordini/pagamenti ordini, chi manca, distributore | soci write, impostazioni, MyACSI | ordine per socio non attivo, export |
| Segreteria | soci, certificati, tesseramenti, pagamenti, import, MyACSI, audit | utenti/ruoli, impostazioni sistema | invito wizard, MyACSI preview |
| Tesoreria (ruolo custom da pagamenti) | pagamenti/spese/bilancio se assegnati | anagrafiche write, contenuti | incasso, export prima nota |
| Eventi | eventi/iscrizioni/check-in/pagamenti eventi | soci write, vestiario | pubblicazione + bozza avviso |
| Comunicazioni | comunicazioni, mailing, contenuti, approva avvisi pubblicazione | soci write, impostazioni | approva bozza email/Telegram |
| Incaricato MyACSI (myacsi.manage) | tab MyACSI, preview sync approvata | modifiche MyACSI senza approvazione Filippo | export/preview, nessun delete |
| Admin | tutto, ruoli multipli, anteprima cosa vede ruolo | segreti in chat/Git | assegna 2 ruoli, verifica unione |

Casi negativi obbligatori: permesso revocato, ruolo custom vuoto, errore
lettura permessi (fail-closed), socio che apre /gestione, staff senza
myacsi.manage che apre /gestione/myacsi, ordine/certificato di altro socio.
