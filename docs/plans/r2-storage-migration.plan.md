# Migrazione dei file da Firebase Storage a Cloudflare R2

## Obiettivo
Rimuovere la dipendenza da Firebase Storage/Blaze mantenendo Firebase Auth, Firestore e Cloud Scheduler. Tutti gli oggetti R2 restano in un bucket privato con giurisdizione UE; solo chiavi `media/` generate dal server sono leggibili pubblicamente tramite una rotta proxy dedicata. Certificati e documenti sanitari restano protetti da `/api/documenti`, autorizzazione per proprietario/permesso e audit.

## Passi
1. Aggiungere test per configurazione R2, namespace delle chiavi e checklist di messa in esercizio.
2. Implementare il client server-side R2 e l'upload/download/delete di oggetti, mantenendo separati i prefissi pubblici e privati.
3. Spostare tutte le chiamate di file e creare il proxy pubblico limitato ai media; rimuovere SDK, regole e configurazione Firebase Storage non più usati.
4. Aggiornare checklist, deploy delle sole regole/indici Firestore, variabili hosting e documentazione operativa.
5. Preview pubblicata; il primo build ha trovato un export mancante di `downloadMedia`, corretto prima del build riuscito. I test unitari non sono stati eseguiti in questo ambiente.
6. Restano necessari bucket R2 privato `eu`, credenziali R2 nelle schede hosting, deploy/verifica Firebase e prova runtime; la milestone resta in corso fino a tali verifiche.

## Compatibilità con l'API S3 di R2
Dall'SDK AWS 3.729 il client S3 calcola di default un checksum CRC32 sugli upload; R2 non lo implementa e risponde `NotImplemented` su `x-amz-checksum-crc32`, quindi ogni `PutObject` fallirebbe. Il client in `src/lib/r2-storage.ts` imposta `requestChecksumCalculation` e `responseChecksumValidation` a `WHEN_REQUIRED`, la configurazione indicata da Cloudflare per l'uso con R2. L'integrità resta garantita dalla firma SigV4 e dall'ETag calcolato da R2.

## Rischi e contenimento
- Un oggetto privato non deve essere ottenibile tramite `/api/media`: il proxy accetta solo chiavi R2 nuove con prefisso `media/`.
- Nessun bucket pubblico o URL diretto R2 per immagini e certificati.
- I file già caricati in Firebase non vengono copiati automaticamente; eventuali immagini esistenti vanno ricaricate come media R2, mentre i dati dei certificati e documenti restano negati finché non sono migrati in modo verificato.
- R2 ha una quota gratuita mensile limitata; oltre le quote pubblicate si applicano costi. La giurisdizione `eu` va selezionata alla creazione e non è modificabile successivamente.
