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

## Evidenza QA demo locale 2027-01-02 (lane QA, HTTP su build produzione locale)

Metodo: demo locale (`DATA_BACKEND=demo AUTH_BACKEND=demo`, account documentati
in `docs/DEMO_LOCALE.md`), crawl HTTP 14 pubbliche + 9 area + 30 gestione per
anonimo/socio/segreteria+comunicazioni/vestiario+eventi/admin. Nessun browser
reale, nessun dato reale, nessuna produzione toccata.

- Anonimo: pubbliche 200 (tranne `/sponsor` 404, pagina inesistente), area e
  gestione redirect 307 a `/login?next=...`.
- Socio base: 9/9 area ok, 30/30 gestione negate (redirect `/area`), scheda
  altro socio negata, ricevuta altrui 404 senza dati, ricevuta propria ok.
- Segreteria+comunicazioni (multi-ruolo, unione permessi): gestione ok incl.
  MyACSI/comunicazioni/contenuti/mailing; negate vestiario, eventi, utenti,
  impostazioni, messa-in-esercizio, stagioni, check-in.
- Vestiario+eventi (multi-ruolo): ok vestiario/eventi/pagamenti/check-in;
  negate MyACSI, certificati, tesseramenti, comunicazioni, contenuti,
  utenti, impostazioni, messa-in-esercizio, audit, importa.
- Admin: 39/39 area+gestione ok.
- Cookie invalido/uid inesistente/vuoto: redirect login (fail-closed).
- Mobile: solo verifica HTTP/CSS (viewport `width=device-width,
  viewport-fit=cover`, UA iPhone 200, `overflow-x: clip`, tabelle
  scrollabili); viewport reale/browser non provato in questa lane.
- Osservazione permessi larghi da preset: `members.read` apre anche
  famiglie/verbali/libro-soci, `payments.manage` apre spese/fornitori/
  rimborsi a vestiario/eventi/segreteria. Coerente col codice, da confermare
  come voluto dal club.
- Bug corretti in questa lane: dashboard gestione mostrava link/card verso
  sezioni negate al ruolo (ora condizionati al permesso); seed demo
  tesseramenti senza `seasonYear`/`paymentStatus`/`feeCents` («Tesseramento
  undefined» in area socio, ora «2027 · Pagato»); nome cookie sessione
  allineato a `pb_session` in codice/AGENTS.
- Resta da provare dal browser Filippo (produzione, suo account admin):
  messa in esercizio reale (stato noto 14 pronti/1 da controllare/1 da fare
  cron: identificare la voce «da controllare»), cron GitHub Actions
  (secret/variable presenti per nome, run schedulato o manuale verde, voce
  cron che passa a pronta), ruoli reali non demo, viewport mobile reale.
