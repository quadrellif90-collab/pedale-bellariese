# Roadmap — Pedale Bellariese

Roadmap operativa per il prossimo agente (o per il club). Fonti di verità: `AGENTS.md` (regole), `docs/STATUS.md` (stato), `docs/DATA_MODEL.md` (schema), `docs/DECISIONS.md` (scelte tecniche). Ogni fase parte solo se la precedente è chiusa; le voci senza codice nuovo sono segnalate.

## Fase 0 — Mettere in esercizio (nessun codice, operazioni)

1. Inserire le chiavi FreeMilk (`APPWRITE_PROJECT_ID`, `APPWRITE_API_KEY`, `APP_URL`, `BOOTSTRAP_ADMIN_EMAIL`, poi `BREVO_API_KEY` e `TELEGRAM_BOT_TOKEN`).
2. Primo Run: verificare il bootstrap in Impostazioni → Sistema; registrare il primo admin con l'email di bootstrap e verificare l'email.
3. Attivare gli operatori (ruoli + MFA TOTP da Gestione → Sicurezza MFA) e configurare webhook Telegram e URL webhook Brevo.
4. Import dati reali (soci, certificati, documenti), verifica dei certificati in attesa, tesseramenti e quote correnti.
5. Attivare il piano Appwrite Start (backup giornalieri) e fare un test di ripristino su database di prova.
6. Dominio pubblico (Publish) e aggiornamento `APP_URL`, poi ridistribuire il cron.

## Fase 1 — Consolidamento e affidabilità (codice)

- [ ] **Transazioni per capienze e limiti**: usare le transazioni di Appwrite TablesDB (o un contatore con retry + vincolo unico) su `event_registration` (`registerEventAction`) e `clothing_order` (`submitOrderAction`) per evitare sovraprenotazioni su volumi alti.
- [ ] **Rate limiting distribuito**: sostituire la mappa in memoria (`src/lib/rate-limit.ts`) con uno store condiviso (tabella `rate_limits` sul DB, finestre a chiave `key+bucket`) mantenendo la stessa API.
- [ ] **Test end-to-end**: Playwright su preview (login, MFA, registrazione evento, ordine vestiario, invio comunicazione di test, conferma import); CI su GitHub Actions con `npm ci`, `typecheck`, `test`, `build` (Vitest compreso) a ogni push.
- [ ] **Test di import**: unità sul parser CSV/XLSX (mapping intestazioni, errori, avvisi, `missingFiles`) in `src/lib/import.ts`.
- [ ] **Hardening HTTP**: header di sicurezza (CSP restrittiva, HSTS, `X-Frame-Options`, `Permissions-Policy`) in `next.config.ts`; verifica che non blocchino media Appwrite e service worker.
- [ ] **Recupero account MFA**: pagina dedicata «ho perso il telefono» (codice di recupero + mail di soccorso alla segreteria, log audit).
- [ ] **Gestione segreti di sistema**: sezione in Impostazioni per rigenerare `cron_secret` / webhook secret con avviso di ridistribuzione della Function.

## Fase 2 — Lavoro d'ufficio in meno (report e documenti)

- [ ] **Export CSV/XLSX da UI** per soci, tesseramenti, pagamenti, ordini e iscrizioni (da dashboard e scheda socio), con filtri correnti; riga per fornitore dei capi ordinati (nome, taglia, quantità, prezzo) pronta da girare al fornitore.
- [ ] **PDF e stampe**: tessera soci con QR (collegamento all'area soci), lettera di benvenuto, lista iscritti evento con pettorali, scontrino/ricevuta di pagamento (numeri da `payments.receipt_no`).
- [ ] **Check-in eventi**: QR per soci (collegamento a `/area`), pagina operatore con ricerca e conferma presenza (nuovo campo `checked_in_at` su `event_registrations`).
- [ ] **Campi personalizzati evento**: usare la colonna predisposta `events.custom_fields` (JSON schema) con rendering automatico nel form iscrizione e nelle risposte.
- [ ] **Calendario**: feed ICS pubblico per eventi (`/eventi.ics`), import ICS per eventi ricorrenti.
- [ ] **RSS/news**: feed RSS delle news (`/news/rss.xml`), sitemap.xml e robots.txt, meta OG per eventi/news.
- [ ] **Vestiario: consegne**: stato «pronto per ritiro»/«consegnato» con data e firma, riepilogo ritiri per socio; magazzino (giacenze per variante, decremento alla consegna).

## Fase 3 — Comunicazioni avanzate

- [ ] **Immagini e allegati** nelle comunicazioni (bucket `media` già presente); Markdown con immagini embed.
- [ ] **Statistica apertura/click** via webhook Brevo (`delivered`, `opened`, `click`) sulla coda `message_deliveries` (fatturato `open_count`, `click_count`).
- [ ] **Segmenti salvati**: named audience (tag, evento, filtri certificati/quota) riusabili dal composer.
- [ ] **Digest configurabile** (giornaliero/settimanale) di scadenze e novità per lo staff, già predisposto dai promemoria.
- [ ] **WhatsApp/SMS** (opzionale): canale di soccorso per certificati urgenti, con API esterna e consenso esplicito; valutare solo se il club lo chiede.

## Fase 4 — Pagamenti online e contabilità (decidere con il club)

- [ ] PSP online (Stripe o SumUp) per quote, iscrizioni eventi e ordini: allo stato attivo i pagamenti sono solo manuali; serve una decisione del club prima di implementare (webhook PSP → `payments`, ricevute PDF, rimborsi).
- [ ] Esport contabile (prima nota, formato per il commercialista) e chiusura di stagione.

## Fase 5 — Accoglienza e comunità

- [ ] **Invito da link**: link firmato per iscrizioni da parte della segreteria con token monouso.
- [ ] **Famiglia e tutori**: più tutei per minorenne, quote familiari, riepilogo per nucleo.
- [ ] **i18n EN** (interfaccia attualmente solo in italiano): scaffolding delle stringhe del sito pubblico, gestionale resta IT.
- [ ] **Miglioramenti UX**: aspetto/osservazioni da smoke test reali, dark mode del sito pubblico, dettagli tipografici, empty state e microcopy.

## Come procedere (per l'agente)

1. Leggere `AGENTS.md` prima di ogni modifica; `docs/STATUS.md` è la checklist da aggiornare a ogni consegna.
2. Ogni voce qui sopra vale una frase di consegna; le voci con `[ ]` sono senza codice già scritto. Nuovi campi/permessi seguono le regole in `AGENTS.md` (schema canonico, matrice permessi, audit).
3. Prima di tutto: chiudere la Fase 0 con il club (le chiavi non si possono inserire da qui) — è il preconditioner di tutto.
4. Preferire modifiche incrementali e verificabili: build (publish preview) a ogni step, test unità dove c'è logica pura, E2E quando la Fase 1 li ha resi disponibili.
