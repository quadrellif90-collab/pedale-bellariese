@AGENTS.md

# CLAUDE.md

Le istruzioni operative per questo repository sono in `AGENTS.md`, importato qui sopra. In sintesi: Firebase Authentication, Firestore e Cloud Scheduler; file su archivio compatibile S3 (Supabase Storage, bucket privato); schema in `src/lib/firebase/indexes.ts` + `firestore.indexes.json` + `firestore.rules`; file media pubblici solo tramite `/api/media`, documenti privati tramite `/api/documenti` con autorizzazione e audit; accesso dati solo lato server; documentazione aggiornata a ogni modifica.
