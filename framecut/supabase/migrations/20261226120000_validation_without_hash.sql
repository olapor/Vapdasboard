-- El análisis lee solo las partes del archivo que necesita, así que ya no puede calcular la huella del
-- archivo entero. Nada la usaba.

drop function public.accept_asset(uuid, uuid, integer, text, text, jsonb);
-- Se lleva la comprobación de `ready`, que la nombraba; se repone sin ella.
alter table public.assets drop column sha256;
alter table public.assets add constraint assets_ready_is_described
  check (status <> 'ready' or (content_type is not null and probe is not null));

create function public.accept_asset(
  p_owner uuid, p_asset uuid, p_attempt integer, p_content_type text, p_probe jsonb
) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.assets set
    status = 'ready', content_type = p_content_type, probe = p_probe, lease_until = null
  where owner_id = p_owner and id = p_asset and status = 'processing' and attempts = p_attempt;
  return found;
end $$;

grant execute on function public.accept_asset(uuid, uuid, integer, text, jsonb) to service_role;
