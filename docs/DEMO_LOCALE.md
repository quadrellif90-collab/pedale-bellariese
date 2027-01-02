# Demo locale completa (senza online)

Prova sito + gestione + area soci in locale, dati fittizi in memoria,
nessuna rete, nessun dato reale. Si azzera a ogni riavvio.

## Avvio
```bash
npm run demo          # sviluppo, http://localhost:3100
npm run build && npm run demo:start   # build produzione locale
```
Equivale a `DATA_BACKEND=demo AUTH_BACKEND=demo DEMO_LOCALE=1 APP_URL=http://localhost:3100`.

Guard anti-produzione: la demo si attiva solo con `NODE_ENV != production`
oppure `DEMO_LOCALE=1` + `APP_URL` localhost. Mai impostare questi flag
sull'hosting: in produzione senza flag locale si ricade su database Supabase/Supabase.

## Login demo (password unica `demo1234`)
| Email | Ruoli | Vede |
| --- | --- | --- |
| admin@pedale.demo | admin | tutto |
| socio@pedale.demo | atleta | area soci |
| segreteria@pedale.demo | segreteria + comunicazioni | soci, certificati, MyACSI, comunicazioni |
| vestiario@pedale.demo | vestiario + eventi | catalogo, campagne, ordini, eventi |

## Seed fittizio
8 soci demo, 34 capi catalogo 2027 (manifest foto), campagna ordini aperta
con ordini, eventi/news pubblicati, 19 sponsor, certificati (valido/in
scadenza/in verifica/mancante), tesseramenti con numero tessera demo
(MyACSI), pagamenti, notifiche staff. Email solo `@pedale.demo`.

## Wizard attivazione demo
Il socio fittizio `demo-m6` ha un invito pendente Admin+Atleta generato dal seed
locale; il link è deterministico solo in demo e si ricava da
`demoActivationInvite()` in `src/lib/demo/seed.ts`. Archivio file demo volatile
in memoria per provare anche upload certificato.

## Pagine da provare
Pubbliche: `/`, `/vestiario`, `/eventi`, `/news`, `/club`, `/login`
Gestione (admin): `/gestione`, `/gestione/soci`, `/gestione/vestiario`,
`/gestione/myacsi`, `/gestione/utenti`, `/gestione/eventi`,
`/gestione/comunicazioni`, `/gestione/impostazioni`
Area soci: `/area`, `/area/vestiario`, `/area/certificati`, `/area/preferenze`

## Demo database vuoto
`DEMO_EMPTY=1 npm run demo` — bootstrap controllato (settings/ruoli/sponsor/catalogo) + solo admin demo, nessun socio/ordine/evento: audit empty-state prima del ricarico dati corretti.
