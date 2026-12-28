# Modello dati

Fonte di verità: `src/lib/firebase/indexes.ts` (elenco collezioni `COLLECTIONS`) + `firestore.indexes.json` (indici) e `firestore.rules` (permessi). Backend dati: **Cloud Firestore** di Firebase; file: **archivio compatibile S3** (Supabase Storage, bucket privato in regione UE). Ogni documento ha un `id` assegnato da Firestore e campi **camelCase** (`firstName`, `expiresOn`, `paymentStatus`, ...); i form continuano a inviare nomi snake_case, che le Server Actions mappano ai campi. Date e orari sono ISO UTC, le date "di calendario" sono stringhe `YYYY-MM-DD`, gli importi interi in centesimi (`feeCents`, `totalCents`, ...). Tutte le scritture Firestore passano dall'Admin SDK (`src/lib/firebase/firestore.ts`); l'archivio compatibile S3 è accessibile solo dal server e non ha regole Firebase Storage.

## Impostazioni, ruoli, sistema

| Tabella | Contenuto |
| --- | --- |
| `settings` | Righe chiave-valore JSON con id documento = chiave: `site`, `email`, `telegram`, `reminders`, `backup`, `receipts`, `receipt_counter`, `enrollment_counter`, `stripe`, `seasons`, `system`. La riga `backup` contiene la pianificazione del backup: `frequency` (`off` / `daily` / `weekly`, predefinito `off`; la esegue `/api/cron/run`). La riga `reminders` contiene le soglie dei promemoria e il digest settimanale staff: `staff_digest_frequency` (`off` / `weekly`, predefinito `off`) e `staff_digest_day` (1 lunedì – 7 domenica, predefinito 1); quando è attivo, il cron invia allo staff il riepilogo di certificati e tesseramenti in scadenza nei prossimi 30 giorni, quote in scadenza, iscrizioni eventi e ordini vestiario da gestire. La riga `receipts` contiene la numerazione automatica delle ricevute: `prefix`, `startNumber` e `yearlyReset` (predefiniti prefisso vuoto, 1, `true`); la riga `receipt_counter` conserva i progressivi già usati (`byYear` per anno e `globalLast` senza azzeramento annuale) e viene aggiornata in transazione insieme al pagamento. La riga `enrollment_counter` conserva `lastSeq`, l'ultimo progressivo usato per i numeri richiesta dei moduli di iscrizione pubblica (`IS-<anno>-<progressivo>`), aggiornato in transazione. La riga `seasons` contiene `activeYear` (anno della stagione attiva del club, predefinito l'anno corrente a Roma) e `seasons` (cronologia delle stagioni aperte: array di `{ year, openedAt, openedBy, openedByName }`, ordinato dalla più recente). La riga `stripe` contiene `enabled` (pagamenti online con Stripe Checkout abilitati; richiede `STRIPE_SECRET_KEY` e `STRIPE_WEBHOOK_SECRET` nelle variabili d'ambiente dell'hosting). La riga `system` contiene i segreti interni e lo stato del sistema: `cron_secret`, `unsubscribe_secret` (firma dei link di disiscrizione, separato dal cron), `email_secret` (firma dei token senza stato per verifica email, reset password e invito operatore), `telegram_webhook_secret`, `sendgrid_webhook_secret` / `brevo_webhook_secret`, `vapid_public_key` / `vapid_private_key` (sola lettura), `secrets_rotated_at` (oggetto `{ cron, telegram_webhook, brevo_webhook }` con l'ISO dell'ultima rotazione), stato bootstrap e deployment del cron (`cron_deploy_hash`, `cron_function_status`, `tick_function_status`, `cron_function_checked_at`, `cron_deploy_error`, `last_bootstrap_at`, `services_synced_at` = ultimo riallineamento automatico dei servizi), stato del deploy delle regole (`rules_status` = `active` / `error`, `rules_error`, `rules_deploy_hash`, `rules_checked_at`, `rules_deployed_at`) ed esito dei backup: `last_backup_at` (ultimo riuscito, ISO), `last_backup_attempt_at`, `last_backup_source` (`manuale` / `pianificato`), `last_backup_status` (`ok` / `errore`), `last_backup_error`, `last_backup_key` (chiave del backup pianificato in `backups/`), `last_backup_name`, `last_backup_size`, `last_backup_files`, `last_backup_documents`. Le chiavi dei documenti `settings` sono **snake_case** (i documenti delle collezioni sono camelCase). Lo stato dei singoli servizi non è salvato: si legge live da Telegram, dal servizio email e dall'API Firebase Rules. |
| `users` | Mirror dell'account Firebase Auth: `email`, `displayName`, `photoURL`, `emailVerified`. Contiene anche lo stato MFA in `mfa` (`secret` TOTP, `enabled`, `recoveryCodes`). |
| `roles` | Ruoli (`admin`, `segreteria`, `vestiario`, `eventi`, `comunicazioni`, `atleta` + personalizzati). |
| `role_permissions` | Coppie `roleId` / `permission`. Una configurazione dei ruoli inizializzata senza righe per un ruolo revoca i suoi permessi; i preset `ROLE_PRESETS` valgono solo se la configurazione non è ancora inizializzata e il bootstrap è previsto. Errore, timeout o risposta non valida nella lettura negano i permessi protetti (fail-closed). |
| `user_roles` | Assegnazioni utente → ruolo: `userId`, `roleId`, `userEmail`, `userName`, `createdAt`. |
| `audit_log` | Registro attività: `actorUserId`, `actorName`, `action`, `entityType`, `entityId`, `summary`, `metadata` (JSON), `createdAt`. |
| `rate_limits` | Contatori di frequenza condivisi tra istanze: documento con id `rl+hash` della chiave, `hits` (incremento atomico con `FieldValue.increment`), `resetAt`. Le righe scadute da oltre un giorno vengono eliminate dal cron. |

## Soci, certificati, tesseramenti, pagamenti

| Tabella | Contenuto |
| --- | --- |
| `members` | Anagrafica completa: stato (`in_attesa`, `attivo`, `sospeso`, `cessato`), dati personali, residenza, tutore (`guardianName`, `guardianFiscalCode`, `guardianPhone`, `guardianEmail`), contatto emergenza, taglia, tag, note, `prefs` JSON (canali), `user_id` collegato all'account Auth. Le richieste arrivate dal modulo pubblico hanno `status: "in_attesa"`, `source: "modulo-iscrizione"`, `enrollmentRequestNumber`, `enrollmentFormId`, `enrollmentFormSlug`, `enrollmentFormTitle`, `enrollmentSeasonYear`, `enrollmentEventId`, `enrollmentEventTitle`. Per il libro soci sono letti anche `memberType` (tipo socio) e `leftOn` (data di dimissione) quando presenti; in mancanza, il tipo socio arriva dal tesseramento della stagione attiva o più recente e il numero progressivo dal numero tessera del tesseramento oppure dal codice socio. |
| `medical_certificates` | Certificati: tipo, emissione, scadenza, medico, chiave privata nell'archivio, `review_status` (`in_attesa`, `approvato`, `rifiutato`), motivo rifiuto, uploader/verificatore. Lo stato “scaduto/in scadenza” è calcolato. |
| `member_documents` | Documenti generici del socio (identità, modulistica, liberatorie), chiavi private nell'archivio. |
| `membership_types` | Tipi di tesseramento con `name`, `code`, `defaultFeeCents`, `active`, `sortOrder` e, per i tipi copiati in una stagione, `seasonYear` e `copiedFromSeason`. I tipi senza `seasonYear` restano validi come predefiniti del club (compatibilità con i dati esistenti); in Gestione → Stagioni l'apertura di una nuova stagione può copiare i tipi della stagione precedente creandone una copia con `seasonYear` nuova. |
| `memberships` | Tesseramenti per stagione: tipo, federazione, tessera, validità, quota, stato, pagamento, note. `installments` (opzionale) è il piano rate: array di `{ number, amountCents, dueDate, paidOn, paymentId, method, receiptNo }`; lo stato di ogni rata (da pagare, pagata, scaduta), il saldo residuo e `paymentStatus` (`da_pagare`, `parziale`, `pagato`) si calcolano con `src/lib/membership-installments.ts`. |
| `payments` | Incassi manuali (contanti/bonifico/POS) e online con Stripe, collegati a `membership`, `clothing_order` o `event_registration`. `receiptNo` è il numero ricevuta: se non inserito manualmente viene assegnato in transazione dal prossimo progressivo dell'anno (`settings/receipts` + `settings/receipt_counter`). Per le rate: `reason` con la causale esplicita «Quota <stagione> – rata <n>» e `installmentNumber`; `targetType: "membership"`, `targetId` del tesseramento. I pagamenti Stripe hanno `method: "stripe"`, `stripeSessionId` (id della sessione Checkout), `stripeEventId`, `recordedBy: "stripe"` e id documento deterministico `stripe_<sessionId>` per rendere idempotente il webhook; `reference` è l'id della sessione Stripe. Gli incassi manuali dalla gestione hanno id documento deterministico `admin_<chiaveRichiesta>` quando il modulo invia `payment_request_id` (doppi invii idempotenti), importo validato in transazione sul residuo tra totale persistito e pagamenti già collegati e aggiornamento nella stessa transazione dello stato della destinazione (`parziale` per un acconto, `pagato` a saldo). Il numero ricevuta è protetto dal vincolo persistente in `receipt_claims`: un numero manuale già usato viene rifiutato e un numero automatico in collisione viene riassegnato con retry, senza rinominare le ricevute già emesse. La prima nota contabile (`src/lib/accounting-export.ts`) legge `amountCents` come lordo; il netto è `netCents` se presente, altrimenti lordo meno `feeCents` (commissioni) se presenti, altrimenti coincide con il lordo. La stagione di una riga di prima nota si ricava dal tesseramento, dall'ordine/campagna o dall'evento collegato, con ripiego sull'anno di `paidOn`; non servono nuovi campi obbligatori. |
| `receipt_claims` | Vincolo persistente di unicità dei numeri ricevuta: id documento `rcpt_<sha256>` del numero normalizzato (spazi esterni rimossi), campi `receiptNo`, `paymentId`, `year`, `assigned` (numero assegnato automaticamente), `source` (`auto` o `manual`), `createdAt`. Creato con `create` nella stessa transazione del pagamento e mai riassegnato o modificato per una ricevuta già emessa. |

## Vestiario

| Tabella | Contenuto |
| --- | --- |
| `garments` / `garment_variants` | Catalogo capi e varianti (taglia, colore, SKU, prezzo, `stockQty`: giacenza a magazzino, mai negativa). |
| `order_campaigns` | Campagne con finestra `opens_at`/`closes_at`, stato (`draft`, `open`, `closed`, `completed`), `season` (stagione testuale, usata anche per i conteggi per stagione degli ordini), info ritiro, condizioni. |
| `campaign_items` | Capi inclusi in una campagna con prezzo, limite per socio, ordinamento. |
| `clothing_orders` / `order_items` | Ordini dei soci con numero, stato (`ordinato` → `pronto_ritiro` → `consegnato`, oppure `annullato`), pagamento, totale, `deliveredAt` e `pickedUpBy` (data e nome di chi ritira), `processedBy`; righe snapshot con `deliveredQty` (capi già ritirati, mai oltre `quantity`). |

Stato effettivo campagna: `open` solo se `status=open` e `opens_at ≤ adesso ≤ closes_at`.
Ordini di vestiario: i vecchi valori `inviata`/`confermata` si leggono come `ordinato`, `consegnata` come `consegnato`, `annullata` come `annullato`. La consegna registra `deliveredAt` e `pickedUpBy` sull'ordine, somma `deliveredQty` sulle righe e scala `garment_variants.stockQty` per variante (mai sotto zero), impedendo di consegnare più capi di quanti ne sono stati ordinati.

## Eventi

| Tabella | Contenuto |
| --- | --- |
| `events` | Evento: slug, titolo, tipo, descrizione, luogo, orari, `allDay` (giornata intera), finestra iscrizioni, max partecipanti (0 = illimitato), lista d'attesa, quota, note pagamento, copertina, stato; `customFields` (JSON con i campi personalizzati dell'iscrizione: `id`, `label`, `type` `text`/`textarea`/`checkbox`/`select`, `required`, `order`, `options` per la scelta singola). Per gli eventi ricorrenti l'evento di partenza conserva `recurrenceFrequency` (`weekly` o `biweekly`), `recurrenceWeekday` (1 lunedì – 7 domenica), `recurrenceInterval` (settimane, 1–26; la quindicinale usa almeno 2) e `recurrenceUntil` (data di fine inclusa, `YYYY-MM-DD`); tutte le occorrenze della serie condividono `seriesId` e `seriesMasterId` (id della prima occorrenza) e quelle generate automaticamente nascono come bozze (`status: "draft"`, `publishedAt: null`), saltando le date già presenti in calendario. |
| `event_registrations` | Iscrizione socio → evento: `confermata`, `lista_attesa`, `annullata`; `answers` JSON con le risposte ai campi personalizzati per `id` campo (stringa per testi e scelta, booleano per sì/no), pettorale, note, pagamento; `checkedInAt` (ora della presenza al check-in) e `addedManually` (aggiunta a mano dal check-in per chi si presenta senza iscrizione). |

Alla cancellazione di un iscritto confermato, il primo in lista d'attesa viene promosso e riceve una notifica in-app.

## Iscrizioni pubbliche

| Tabella | Contenuto |
| --- | --- |
| `enrollment_forms` | Moduli di iscrizione pubblica (`/iscrizione/<slug>`): `slug`, `title`, `description`, `seasonYear`, `eventId`/`eventTitle` (evento collegato facoltativo), `consents` (array di `{ id, text, version, required }`), `customFields` (JSON con i campi personalizzati: `id`, `label`, `type` `text`/`textarea`/`checkbox`/`select`, `required`, `order`, `options`), `active`, `createdBy`, `createdByName`, `updatedBy`, `createdAt`, `updatedAt`. |
| `enrollment_submissions` | Richieste inviate dal modulo pubblico: `requestNumber` (`IS-<anno>-<progressivo>`), `formId`, `formSlug`, `formTitle`, `seasonYear`, `eventId`, `eventTitle`, `memberId` (socio creato in `in_attesa`), `memberName`, `email`, `isMinor`, `answers` JSON con le risposte ai campi personalizzati per `id` campo, `signatureFileId`/`signatureName` (PNG della firma in `documents/` privato), `consents` (testo, versione e accettazione), `ip`, `status: "in_attesa"`, `createdAt`. |
| `consent_logs` | Registro consensi: `memberId`, `submissionId`, `formId`, `formSlug`, `consentKey`, `text`, `version`, `required`, `accepted`, `acceptedAt` (ISO con data e ora), `ip`. |

L'invio pubblico valida anagrafica, codice fiscale, data di nascita, tutore per i minorenni, consensi obbligatori, campi personalizzati e firma; crea il socio con `status: "in_attesa"` visibile nella coda di approvazione di Gestione → Soci e accoda l'email di conferma con il numero richiesta.

## Verbali di assemblea e consiglio

| Tabella | Contenuto |
| --- | --- |
| `meeting_minutes` | Verbali delle assemblee dei soci e delle riunioni del consiglio direttivo: `type` (`assemblea` o `consiglio`), `title`, `date` (data della seduta, stringa `YYYY-MM-DD`), `place`, `participants` (testo dei presenti), `agenda` (ordine del giorno), `body` (testo del verbale), `createdBy`, `createdByName`, `updatedBy`, `updatedByName`, `createdAt`, `updatedAt`. Visibili in Gestione → Verbali (`/gestione/verbali`) con permesso `members.read` e modificabili con `members.write`; il foglio A4 di stampa è in `/gestione/verbali/[id]`. |

## Contenuti e comunicazioni

| Tabella | Contenuto |
| --- | --- |
| `news_posts` | Articoli: slug, titolo, sommario, Markdown, copertina, categoria, stato, data pubblicazione. |
| `site_pages` | Pagine istituzionali (`chi-siamo`, `diventa-socio`, `privacy`) con Markdown e stato. |
| `sponsors` | Sponsor del sito. |
| `contact_messages` | Messaggi dal modulo contatti. |
| `messages` | Campagne/comunicazioni: titolo, oggetto, Markdown, categoria (`servizio`, `informativa`, `marketing`), canali, audience JSON (per il digest staff `{ kind: "staff_digest", sections, weekKey }`), stato, programmazione, statistiche JSON (`total`, `queued`, `sent`, `failed`, `skipped`, `emailSent`, `opened`, `clicked`, `openRate`, `clickRate`: aperture e click sono consegne email uniche con almeno un evento, le percentuali sono calcolate sulle email inviate). |
| `message_deliveries` | Una riga per consegna: `channel`, `recipientType`/`recipientId`/`recipientName`, `address`, `status` (`in_coda`, `in_corso` durante l'invio, `inviata`, `fallita`, `saltata`), `attempts`, `lastError`, `sentAt`, `claimedAt`/`claimId` (presa in carico temporanea: dopo 15 minuti senza esito la consegna torna in coda), `openedAt`/`clickedAt` (prima apertura/click segnalati dal webhook del provider) e i contatori `openCount`/`clickCount`. Le email partono con `custom_args.deliveryId` per collegare gli eventi del webhook alla consegna giusta. |
| `communication_templates` | Template riutilizzabili (nome, canale, categoria, oggetto, testo, attivo). |
| `communication_images` | Immagini caricate dal composer delle comunicazioni: `fileId` (namespace `media/`), `name`, `alt` (testo alternativo), `width`/`height`, `sizeBytes`, `uploadedBy`/`uploadedByName`, `uploadedAt`. Il testo delle comunicazioni le cita con `![alt](URL /api/media?fileId=…)`; quelle non citate in `messages` o `communication_templates` sono orfane e si eliminano dal composer. |
| `audience_segments` | Segmenti di pubblico salvati dal composer: `name`, `audienceKind` (`members`, `members_mailing`, `mailing`, `staff`), `audienceStatus` (`attivo`, `tutti`), `audienceFilter` (`all`, `cert_expiring`, `cert_missing`, `membership_unpaid`, `tag`, `event`), `audienceTag`, `audienceEvent`, `audienceEventTitle`, `includeSubscribers`, `createdBy`/`createdByName`, `createdAt`. Visibili e gestibili solo dallo staff con il permesso `communications.send`. |
| `mailing_subscribers` | Iscritti pubblici: email, `firstName`/`lastName`, stato (`in_attesa`, `confermato`, `disiscritto`), token, `source`, `consent`, `unsubscribedAt`. |
| `telegram_links` | Collegamento utente ↔ chat Telegram (una riga per `userId`): `chatId`, `telegramUsername`, `active`, `linkCode` temporaneo con `codeExpiresAt`. |
| `push_subscriptions` | Sottoscrizioni Web Push: `userId`, `endpoint`, `p256dh`, `auth`, `userAgent`, `active`, `createdAt`/`lastSeenAt`. |
| `notifications` | Centro notifiche interno per utente. |
| `reminder_dispatches` | Deduplica promemoria inviati (`ruleKey`, `entityType`/`entityId`, `dueKey`, `sentAt`). I solleciti manuali delle quote usano `ruleKey: membership_payment_reminder`, `entityType: membership` e `dueKey` uguale al giorno a Roma (`YYYY-MM-DD`) per non ripeterli nello stesso giorno. Il digest settimanale staff usa `ruleKey: staff_weekly_digest`, `entityType: week` e `entityId`/`dueKey` uguali alla settimana ISO (`AAAA-Www`) per inviarlo una sola volta a settimana. |
| `import_batches` | Lotti di importazione, risultato JSON e manifest `files` JSON con i file temporanei dell'analisi (chiavi `documents/` private, rimossi alla conferma o dalla pulizia programmata). Il risultato JSON include il formato di provenienza (`preset`, `presetLabel`, `presetDetected`), le colonne riconosciute e non riconosciute (`mappedColumns`, `unmappedColumns`) e i conteggi di creati, aggiornati, saltati e avvisi; il manifest conserva `sheet`, `archive`, `updateExisting` e `preset` per confermare l'analisi con lo stesso formato. |

## File nell'archivio (API S3)

Le chiavi `media/` sono generate dal server e possono essere servite pubblicamente solo tramite `/api/media`; il bucket non deve avere accesso pubblico. Le chiavi `documents/` contengono certificati, documenti e file temporanei e sono scaricabili solo da `/api/documenti` dopo autorizzazione e audit. Le chiavi `backups/` contengono i backup pianificati dal cron (`backups/backup-YYYYMMDDTHHMMSSZ.zip`, forma `^backups/backup-\d{8}T\d{6}Z\.zip$`), si scaricano dalla rotta `/api/backup?ultimo=1` e vengono conservati gli ultimi 7. Le chiavi Firebase Storage legacy non vengono risolte dal proxy e non sono migrate automaticamente.

## Indici principali

Indici di ricerca su email, codice fiscale, stato, scadenze, date eventi, slug, token, `message_id`, `user_id`, `role_id`. Gli indici vengono creati dal bootstrap e quelli mancanti possono essere ricreati rilanciando il bootstrap.

## Estensioni future

- Tabella `migrations`/versioni per migrazioni dati distruttive.
- Campi personalizzati configurabili anche per l'anagrafica dei soci (quelli delle iscrizioni evento sono attivi in `events.customFields`).
- Tracciamento consegne più granulare (webhook Brevo).
