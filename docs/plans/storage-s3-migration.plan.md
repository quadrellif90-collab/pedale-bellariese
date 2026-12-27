# Migrazione dei file da Firebase Storage a un archivio compatibile S3

> **Documento storico di piano**; lo stato corrente è in `docs/ARCHITECTURE.md` e `docs/STATUS.md`.

## Obiettivo
Rimuovere la dipendenza da Firebase Storage/Blaze mantenendo Firebase Auth, Firestore e Cloud Scheduler. Tutti gli oggetti restano in un bucket privato di un archivio compatibile S3 (provider consigliato Supabase Storage, progetto in regione UE, piano gratuito senza carta); solo chiavi `media/` generate dal server sono leggibili pubblicamente tramite una rotta proxy dedicata. Certificati e documenti sanitari restano protetti da `/api/documenti`, autorizzazione per proprietario/permesso e audit.

## Passi
1. Aggiungere test per configurazione dell'archivio, namespace delle chiavi e checklist di messa in esercizio.
2. Implementare il client server-side S3 e l'upload/download/delete di oggetti, mantenendo separati i prefissi pubblici e privati.
3. Spostare tutte le chiamate di file e creare il proxy pubblico limitato ai media; rimuovere SDK, regole e configurazione Firebase Storage non più usati.
4. Aggiornare checklist, deploy delle sole regole/indici Firestore, variabili hosting e documentazione operativa.
5. Preview pubblicata; il primo build ha trovato un export mancante di `downloadMedia`, corretto prima del build riuscito. I test unitari sono eseguiti dalla CI.
6. Restano necessari bucket privato e credenziali `S3_*` nelle schede hosting, deploy/verifica Firebase e prova runtime; la milestone resta in corso fino a tali verifiche.

## Compatibilità con l'API S3
Dall'SDK AWS 3.729 il client S3 calcola di default un checksum flessibile sugli upload; non tutti i provider compatibili lo implementano (R2 risponde `NotImplemented` su `x-amz-checksum-crc32`, Supabase non accetta `Content-MD5`), quindi ogni `PutObject` fallirebbe. Il client in `src/lib/object-storage.ts` imposta `requestChecksumCalculation` e `responseChecksumValidation` a `WHEN_REQUIRED`. L'integrità resta garantita dalla firma SigV4 e dall'ETag calcolato dal provider.

## Perché non Cloudflare R2
R2 è la scelta più capiente (10 GB gratuiti), ma l'attivazione richiede una carta di pagamento e l'accettazione di un addebito automatico oltre le soglie: una decisione del club, non dell'agente. Il codice non dipende dal provider, quindi passare a R2 in seguito significa solo cambiare i cinque valori `S3_*`.

## Rischi e contenimento
- Un oggetto privato non deve essere ottenibile tramite `/api/media`: il proxy accetta solo chiavi generate con prefisso `media/`.
- Nessun bucket pubblico o URL diretto del provider per immagini e certificati.
- I file già caricati in Firebase non vengono copiati automaticamente; eventuali immagini esistenti vanno ricaricate come media dell'archivio, mentre i dati dei certificati e documenti restano negati finché non sono migrati in modo verificato.
- Il piano gratuito ha quote limitate (Supabase: 1 GB e file fino a 50 MB; R2: 10 GB con carta): il backup degli oggetti va tenuto separato dal bucket di lavoro.
