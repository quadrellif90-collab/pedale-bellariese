-- Migrazione Supabase -> Supabase (Filippo, 2027-01-01): tabella documenti
-- generica JSONB, una riga per documento database Supabase (collection + id).
-- Accesso SOLO server con service role: RLS attiva senza policy per anon e
-- authenticated (deny-by-default); la service role bypassa le RLS.
create table if not exists public.documents (
  collection text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (collection, id)
);

create index if not exists documents_collection_idx
  on public.documents (collection);
create index if not exists documents_data_gin_idx
  on public.documents using gin (data jsonb_path_ops);
-- Campi di join/ricerca piu usati dal gestionale.
create index if not exists documents_member_idx
  on public.documents (collection, (data ->> 'memberId'));
create index if not exists documents_user_idx
  on public.documents (collection, (data ->> 'userId'));
create index if not exists documents_email_idx
  on public.documents (collection, (data ->> 'email'));
create index if not exists documents_status_idx
  on public.documents (collection, (data ->> 'status'));

alter table public.documents enable row level security;
-- Nessuna policy: anon/authenticated non leggono e non scrivono nulla.
revoke all on public.documents from anon, authenticated;
grant all on public.documents to service_role;

-- Aggiornamento atomico updated_at lato DB.
create or replace function public.documents_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
drop trigger if exists documents_touch_trg on public.documents;
create trigger documents_touch_trg
  before update on public.documents
  for each row execute function public.documents_touch();
