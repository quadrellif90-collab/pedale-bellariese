# Stato del progetto

Aggiornare questo file a ogni modifica significativa (agenti: è la vostra checklist).

## Implementato

- [x] App Next.js 16 (App Router, TypeScript, Tailwind), Dockerfile, PWA manifest + service worker.
- [x] Schema Appwrite completo (32 tabelle) + bootstrap idempotente + bucket + Function cron + segreti interni.
- [x] Auth: registrazione atleta, login, logout, verifica email, recupero/reimpostazione password, primo admin via `BOOTSTRAP_ADMIN_EMAIL`.
- [x] Ruoli e permessi configurabili (preset + ruoli custom + matrice), registro attività.
- [x] Sito pubblico: home, club, news, eventi, vestiario, diventa socio, contatti, privacy, disiscrizione, pagine auth, 404.
- [x] Area soci: panoramica, profilo, certificati e documenti (upload/download privati), tesseramento, vestiario con ordini a finestra, eventi con lista d'attesa e promozione, comunicazioni, preferenze canali + Telegram + push.
- [x] Gestione: dashboard, soci (creazione/modifica/stato), certificati (approva/rifiuta), tesseramenti e incassi, vestiario (capi, varianti, campagne, ordini), eventi (creazione, modifica, iscritti), comunicazioni (composer multi-canale, test, programmazione, log), mailing list, contenuti (news + pagine), import CSV/XLSX + ZIP PDF, utenti e ruoli, impostazioni (sito, email, Telegram, promemoria, sistema/cron).
- [x] Notifiche: Brevo, Telegram (bot + canale + webhook), Web Push VAPID, centro notifiche interno; coda con retry e statistiche.
- [x] Promemoria: certificati, tesseramenti, campagne vestiario, digest compleanni; deduplica.
- [x] Mailing list pubblica con doppio opt-in, conferma e disiscrizione.
- [x] Documentazione per agenti e operativa; test unitari su funzioni di dominio e utility.

## Non ancora implementato / limiti noti

- [ ] Rate limiting applicativo su login e moduli pubblici (oltre all'honeypot presente); Appwrite applica i propri limiti sulle API e le email di autenticazione.
- [ ] MFA TOTP applicativa per operatori (Appwrite Auth la supporta; UI e flusso di login non ancora realizzati).
- [ ] Export dati socio / anonimizzazione GDPR da UI (previsto: aggiungere azioni dedicate).
- [ ] Webhook Brevo per bounce/disiscrizioni (gestione automatica rimbalzi).
- [ ] Filtri aggiuntivi audience per eventi e tag; template comunicazioni editabili da UI (tabella predisposta).
- [ ] Gestione sponsor e messaggi dal modulo contatti da UI (tabelle `sponsors`, `contact_messages` già popolate/lette dal sito).
- [ ] Test end-to-end browser automatizzati.
- [ ] Concorrenza su capienze eventi e limiti ordini basata su conteggio applicativo (transazioni Appwrite non ancora usate); sufficiente per volumi di club, da rafforzare se necessario.
- [ ] L'anteprima import non conserva i file: la conferma richiede di ricaricare gli stessi file.
- [ ] La registrazione incasso completa (con riga in `payments`) da UI è esposta per i tesseramenti; per ordini vestiario e iscrizioni eventi si aggiorna lo stato pagamento. Il tracciato `payments` e l'azione `adminRecordPaymentAction` supportano già anche `clothing_order` e `event_registration`.

## Verifiche eseguite

- Build Docker completo e typecheck Next.js: **passato** tramite pubblicazione preview FreeMilk (`npm install`, `npm run build`).
- Smoke test nel browser e test end-to-end: non eseguiti in questo ambiente.
- Test Vitest: inclusi nel repo, non eseguiti qui (nessuna shell); eseguibili con `npm run test` in locale/CI.
- Runtime con Appwrite reale (bootstrap, login, invii): da verificare dopo l'inserimento delle chiavi e il primo Run.
