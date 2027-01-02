@AGENTS.md

# CLAUDE.md

Le istruzioni operative per questo repository sono in `AGENTS.md`, importato qui sopra. In sintesi: Supabase Authentication, database Supabase e Cloud Scheduler; file su archivio compatibile S3 (Supabase Storage, bucket privato); schema in `src/lib/data/collections.ts` + `supabase/migrations (indici)` + `supabase/migrations (RLS)`; file media pubblici solo tramite `/api/media`, documenti privati tramite `/api/documenti` con autorizzazione e audit; accesso dati solo lato server; documentazione aggiornata a ogni modifica.
