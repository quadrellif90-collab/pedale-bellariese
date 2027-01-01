-- Transazioni atomiche documenti (Filippo, 2027-01-01): una RPC applica
-- tutte le operazioni in una sola transazione Postgres; se una fallisce
-- (guard di versione, create duplicato, update/delete mancante) rollback totale.
-- ops: [{"op":"set|create|update|delete","collection":"...","id":"...",
--        "data":{...},"merge":true,"guardUpdatedAt":"ISO|null"}]
-- guardUpdatedAt: optimistic concurrency sul campo data.updatedAt letto prima.
create or replace function public.documents_apply_ops(ops jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  item jsonb;
  current_data jsonb;
  applied integer := 0;
begin
  if ops is null or jsonb_typeof(ops) <> 'array' then
    raise exception 'ops deve essere un array JSON';
  end if;
  for item in select * from jsonb_array_elements(ops) loop
    if coalesce(item->>'collection','') = '' or coalesce(item->>'id','') = '' then
      raise exception 'operazione senza collection/id';
    end if;
    select data into current_data from public.documents
      where collection = item->>'collection' and id = item->>'id'
      for update;
    if item ? 'guardUpdatedAt' and item->'guardUpdatedAt' <> 'null'::jsonb then
      if current_data is null or coalesce(current_data->>'updatedAt','') <> item->>'guardUpdatedAt' then
        raise exception 'conflitto di versione su %/%', item->>'collection', item->>'id';
      end if;
    end if;
    case item->>'op'
      when 'create' then
        if current_data is not null then
          raise exception 'documento gia esistente %/%', item->>'collection', item->>'id';
        end if;
        insert into public.documents(collection,id,data)
          values(item->>'collection', item->>'id', coalesce(item->'data','{}'::jsonb));
      when 'set' then
        if coalesce((item->>'merge')::boolean,false) and current_data is not null then
          update public.documents set data = current_data || coalesce(item->'data','{}'::jsonb)
            where collection=item->>'collection' and id=item->>'id';
        else
          insert into public.documents(collection,id,data)
            values(item->>'collection', item->>'id', coalesce(item->'data','{}'::jsonb))
          on conflict(collection,id) do update set data=excluded.data;
        end if;
      when 'update' then
        if current_data is null then
          raise exception 'documento non trovato %/%', item->>'collection', item->>'id';
        end if;
        update public.documents set data = current_data || coalesce(item->'data','{}'::jsonb)
          where collection=item->>'collection' and id=item->>'id';
      when 'delete' then
        if current_data is null then
          raise exception 'documento non trovato %/%', item->>'collection', item->>'id';
        end if;
        delete from public.documents
          where collection=item->>'collection' and id=item->>'id';
      else
        raise exception 'operazione non supportata: %', item->>'op';
    end case;
    applied := applied + 1;
  end loop;
  return applied;
end;
$$;
revoke all on function public.documents_apply_ops(jsonb) from public, anon, authenticated;
grant execute on function public.documents_apply_ops(jsonb) to service_role;
