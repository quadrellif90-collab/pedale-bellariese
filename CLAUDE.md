@AGENTS.md

# CLAUDE.md

Le istruzioni operative per questo repository sono in `AGENTS.md`, importato qui sopra. In sintesi: backend Firebase (Auth con session cookie `fb_session`, Firestore, Storage, Cloud Scheduler), schema canonico in `src/lib/firebase/indexes.ts` + `firestore.indexes.json` + `firestore.rules`/`storage.rules`, documenti Firestore a campi camelCase, accesso ai dati solo con l'Admin SDK (`src/lib/firebase/firestore.ts`) lato server, Server Actions in `src/app/actions.ts`, permessi con `requireStaffPage`/`requirePermission`, documentazione aggiornata a ogni modifica.
