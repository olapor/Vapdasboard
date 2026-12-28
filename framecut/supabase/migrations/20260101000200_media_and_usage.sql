-- Archivos, cuotas y consumo, y las funciones de proyecto que dependen de ellos.

-- ───────────────────────────────────────────────────────────────────────── Archivos

-- reserved → uploading → processing → ready
--                                  └→ rejected
-- Una subida abandonada no cambia de estado: `expire_uploads` borra la fila y libera su espacio.
create table public.assets (
  owner_id uuid not null references public.profiles (user_id) on delete cascade,
  id uuid not null,
  name text not null check (char_length(name) between 1 and 255),
  bytes bigint not null check (bytes between 1 and 4294967296),
  status text not null default 'reserved'
    check (status in ('reserved', 'uploading', 'processing', 'ready', 'rejected')),
  r2_key text not null unique check (r2_key ~ '^originals/[0-9a-f-]{36}$'),
  upload_id text,
  upload_expires_at timestamptz not null default now() + interval '24 hours',
  attempts smallint not null default 0,
  lease_until timestamptz,
  rejection text,
  content_type text,
  sha256 text check (sha256 ~ '^[0-9a-f]{64}$'),
  probe jsonb,
  created_at timestamptz not null default now(),
  primary key (owner_id, id),
  check ((status = 'rejected') = (rejection is not null)),
  check (status <> 'ready' or (content_type is not null and sha256 is not null and probe is not null)),
  check (status not in ('uploading', 'processing') or upload_id is not null)
);
create index assets_storage on public.assets (owner_id) include (bytes) where status <> 'rejected';
create index assets_open_uploads on public.assets (upload_expires_at)
  where status in ('reserved', 'uploading');
create index assets_to_validate on public.assets (created_at) where status = 'processing';

create table public.asset_variants (
  owner_id uuid not null,
  asset_id uuid not null,
  kind text not null check (kind in ('proxy', 'thumbnail', 'waveform')),
  r2_key text not null unique check (r2_key ~ '^variants/[0-9a-f-]{36}$'),
  bytes bigint not null check (bytes > 0),
  created_at timestamptz not null default now(),
  primary key (owner_id, asset_id, kind),
  foreign key (owner_id, asset_id) references public.assets (owner_id, id) on delete cascade
);

-- Qué proyectos usan cada archivo: uno duplicado comparte los del original. Solo crece mientras el
-- proyecto exista, porque «deshacer» puede devolverle un archivo que el último guardado ya no menciona.
create table public.project_assets (
  owner_id uuid not null,
  project_id uuid not null,
  asset_id uuid not null,
  primary key (owner_id, project_id, asset_id),
  foreign key (owner_id, project_id) references public.projects (owner_id, id) on delete cascade,
  foreign key (owner_id, asset_id) references public.assets (owner_id, id) on delete cascade
);
create index project_assets_asset on public.project_assets (owner_id, asset_id);

alter table public.assets enable row level security;
alter table public.asset_variants enable row level security;
alter table public.project_assets enable row level security;
create policy "Cada usuario ve sus archivos" on public.assets
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Cada usuario ve las variantes de sus archivos" on public.asset_variants
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Cada usuario ve qué archivos usan sus proyectos" on public.project_assets
  for select to authenticated using (owner_id = (select auth.uid()));
-- Las claves de almacenamiento no se enseñan: para descargar se pide una URL firmada.
grant select (owner_id, id, name, bytes, status, rejection, content_type, sha256, probe, created_at)
  on public.assets to authenticated;
grant select (owner_id, asset_id, kind, bytes, created_at) on public.asset_variants to authenticated;
grant select on public.project_assets to authenticated;
grant select on public.assets, public.asset_variants, public.project_assets to service_role;

-- ───────────────────────────────────────────────────────────────────────── Cola de borrado

-- Objetos de R2 que ya no pertenecen a nadie. No referencia a la cuenta: tiene que sobrevivirla.
create table public.storage_deletions (
  r2_key text primary key check (r2_key ~ '^(originals|variants|exports)/[0-9a-f-]{36}$'),
  -- Subida multiparte que hay que cancelar antes: sus partes ocupan espacio aunque no haya objeto.
  upload_id text,
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  enqueued_at timestamptz not null default now()
);
create index storage_deletions_due on public.storage_deletions (next_attempt_at);

alter table public.storage_deletions enable row level security;
grant select on public.storage_deletions to service_role;

create function public.enqueue_storage_deletion(p_r2_key text, p_upload_id text default null) returns void
language sql security definer set search_path = '' as $$
  insert into public.storage_deletions (r2_key, upload_id) values (p_r2_key, p_upload_id)
  on conflict (r2_key) do update set
    upload_id = coalesce(excluded.upload_id, storage_deletions.upload_id), next_attempt_at = now()
$$;

-- Entrega objetos por borrar y los aparta con espera creciente. Borrar en R2 es repetible, así que si el
-- proceso muere a mitad basta con que otro lo intente después.
create function public.claim_storage_deletions(p_limit integer) returns jsonb
language sql security definer set search_path = '' as $$
  with due as (
    select r2_key from public.storage_deletions
    where next_attempt_at <= now()
    order by next_attempt_at limit least(p_limit, 1000)
    for update skip locked
  ), claimed as (
    update public.storage_deletions deletion set
      attempts = attempts + 1,
      next_attempt_at = now() + least(interval '5 minutes' * power(2, attempts), interval '1 day')
    from due where deletion.r2_key = due.r2_key
    returning deletion.r2_key, deletion.upload_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('key', r2_key, 'uploadId', upload_id)), '[]') from claimed
$$;

create function public.finish_storage_deletion(p_r2_key text) returns void
language sql security definer set search_path = '' as $$
  delete from public.storage_deletions where r2_key = p_r2_key
$$;

-- ───────────────────────────────────────────────────────────────────────── Consumo

create table public.usage_ledger (
  id bigint generated always as identity primary key,
  owner_id uuid not null references public.profiles (user_id) on delete cascade,
  kind text not null check (kind in ('storage_bytes', 'render_seconds')),
  reason text not null check (reason in ('reserve', 'release', 'settle')),
  amount bigint not null,
  -- Archivo o trabajo de render que lo causó. Puede haberse borrado ya: no es una clave ajena.
  reference uuid not null,
  -- Mes natural en UTC. Una devolución se apunta en el mes de su reserva.
  period date not null default date_trunc('month', now() at time zone 'utc')::date,
  created_at timestamptz not null default now(),
  check (case when reason = 'reserve' then amount > 0 else amount <= 0 end)
);
create index usage_ledger_totals on public.usage_ledger (owner_id, kind, period) include (amount);
-- Un trabajo reserva una vez y se cierra una vez, aunque el proceso repita la llamada.
create unique index usage_ledger_render_reserve on public.usage_ledger (owner_id, reference)
  where kind = 'render_seconds' and reason = 'reserve';
create unique index usage_ledger_render_close on public.usage_ledger (owner_id, reference)
  where kind = 'render_seconds' and reason <> 'reserve';

alter table public.usage_ledger enable row level security;
create policy "Cada usuario ve su consumo" on public.usage_ledger
  for select to authenticated using (owner_id = (select auth.uid()));
grant select on public.usage_ledger to authenticated, service_role;

create function private.protect_ledger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Única excepción: la cuenta entera se está borrando y su perfil ya no existe.
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.profiles where user_id = old.owner_id) then return old; end if;
  end if;
  perform private.fail('ledger_is_append_only', 403);
  return null;
end $$;

create trigger protect_ledger before update or delete on public.usage_ledger
  for each row execute function private.protect_ledger();
create trigger protect_ledger_truncate before truncate on public.usage_ledger
  for each statement execute function private.protect_ledger();

-- Lo ocupado se calcula de los propios archivos: así no puede desviarse de lo que hay. El apunte en el
-- libro lo hace el disparador, y la suma de ambos coincide siempre.
create function private.storage_used(p_owner uuid) returns bigint
language sql stable set search_path = '' as $$
  select coalesce(sum(bytes), 0)::bigint from public.assets
  where owner_id = p_owner and status <> 'rejected'
$$;

create function private.render_used(p_owner uuid) returns bigint
language sql stable set search_path = '' as $$
  select coalesce(sum(amount), 0)::bigint from public.usage_ledger
  where owner_id = p_owner and kind = 'render_seconds'
    and period = date_trunc('month', now() at time zone 'utc')::date
$$;

create function private.track_asset() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_charged boolean := tg_op <> 'INSERT' and old.status <> 'rejected';
begin
  if tg_op = 'INSERT' then
    insert into public.usage_ledger (owner_id, kind, reason, amount, reference)
    values (new.owner_id, 'storage_bytes', 'reserve', new.bytes, new.id);
    return null;
  end if;
  if tg_op = 'UPDATE' and new.status <> 'rejected' then return null; end if;
  if not v_charged then return null; end if;

  perform public.enqueue_storage_deletion(old.r2_key, old.upload_id);
  insert into public.usage_ledger (owner_id, kind, reason, amount, reference)
  select old.owner_id, 'storage_bytes', 'release', -old.bytes, old.id
  from public.profiles where user_id = old.owner_id; -- Nada que apuntar si se borra la cuenta.
  return null;
end $$;

create trigger track_asset after insert or delete or update of status on public.assets
  for each row execute function private.track_asset();

create function private.drop_variant_object() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' or new.r2_key <> old.r2_key then
    perform public.enqueue_storage_deletion(old.r2_key);
  end if;
  return null;
end $$;

create trigger drop_variant_object after delete or update of r2_key on public.asset_variants
  for each row execute function private.drop_variant_object();

create function private.account_usage(p_owner uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'plan', to_jsonb(private.effective_plan(p_owner)),
    'storageBytes', private.storage_used(p_owner),
    'renderSeconds', private.render_used(p_owner),
    'projects', (select count(*) from public.projects where owner_id = p_owner))
$$;

create function public.my_usage() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.account_usage(private.current_account())
$$;

create function public.account_usage(p_owner uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.account_usage(p_owner)
$$;

-- ───────────────────────────────────────────────────────────────────────── Proyectos

create function private.link_assets(p_owner uuid, p_project uuid, p_document jsonb) returns void
language sql set search_path = '' as $$
  insert into public.project_assets (owner_id, project_id, asset_id)
  select p_owner, p_project, asset.id from public.assets asset
  where asset.owner_id = p_owner and p_document -> 'assets' ? asset.id::text
  on conflict do nothing
$$;

create function public.create_project(p_document jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := private.current_account();
  v_project uuid := private.check_document(p_document);
begin
  perform private.lock_account(v_owner);
  if exists (select 1 from public.projects where owner_id = v_owner and id = v_project) then
    perform private.fail('project_exists', 409);
  end if;
  if (select count(*) from public.projects where owner_id = v_owner)
    >= (private.effective_plan(v_owner)).max_projects
  then
    perform private.fail('project_limit_reached', 403);
  end if;
  perform private.write_summary(v_owner, v_project, p_document);
  insert into public.project_documents (owner_id, project_id, revision, document)
  values (v_owner, v_project, 1, p_document);
  perform private.link_assets(v_owner, v_project, p_document);
  return 1;
end $$;

-- Guarda solo si nadie lo ha hecho desde `p_expected_revision`, y devuelve la revisión nueva. Un proyecto
-- que ya no existe da el mismo error que uno modificado, igual que en el almacén local.
create function public.save_project(p_document jsonb, p_expected_revision integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := private.current_account();
  v_project uuid := private.check_document(p_document);
  v_stored public.project_documents;
begin
  perform private.lock_account(v_owner);
  select * into v_stored from public.project_documents
  where owner_id = v_owner and project_id = v_project for update;
  if v_stored.revision is distinct from p_expected_revision or v_stored.revision is null then
    perform private.fail('revision_conflict', 409);
  end if;
  perform private.keep_version(v_stored);
  perform private.write_summary(v_owner, v_project, p_document);
  update public.project_documents set
    document = p_document, revision = v_stored.revision + 1, saved_at = now()
  where owner_id = v_owner and project_id = v_project;
  perform private.link_assets(v_owner, v_project, p_document);
  return v_stored.revision + 1;
end $$;

-- Borra también los archivos que ya no use ningún otro proyecto. Repetirlo no es un error.
create function public.delete_project(p_project uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := private.current_account();
  v_assets uuid[];
begin
  perform private.lock_account(v_owner);
  select array_agg(asset_id) into v_assets from public.project_assets
  where owner_id = v_owner and project_id = p_project;
  delete from public.projects where owner_id = v_owner and id = p_project;
  delete from public.assets asset
  where asset.owner_id = v_owner and asset.id = any (v_assets)
    and not exists (
      select 1 from public.project_assets link
      where link.owner_id = v_owner and link.asset_id = asset.id)
    -- Un documento guardado antes de repetir una subida caducada menciona el archivo sin el vínculo.
    and not exists (
      select 1 from public.project_documents stored
      where stored.owner_id = v_owner and stored.document -> 'assets' ? asset.id::text);
end $$;

create function public.delete_asset(p_asset uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := private.current_account();
begin
  perform private.lock_account(v_owner);
  if exists (
    select 1 from public.project_documents stored
    where stored.owner_id = v_owner and stored.document -> 'assets' ? p_asset::text
  ) then
    perform private.fail('asset_in_use', 409);
  end if;
  delete from public.assets where owner_id = v_owner and id = p_asset;
end $$;

grant execute on function
  public.my_usage(),
  public.create_project(jsonb),
  public.save_project(jsonb, integer),
  public.delete_project(uuid),
  public.delete_asset(uuid)
  to authenticated;

-- ───────────────────────────────────────────────────────────────────────── Subidas (servidor)

create function private.describe_asset(p_asset public.assets) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'status', p_asset.status, 'name', p_asset.name, 'bytes', p_asset.bytes, 'key', p_asset.r2_key,
    'uploadId', p_asset.upload_id, 'contentType', p_asset.content_type)
$$;

create function public.read_asset(p_owner uuid, p_asset uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.describe_asset(asset) from public.assets asset
  where owner_id = p_owner and id = p_asset
$$;

-- Aparta el espacio antes de que exista la subida. Repetirla con el mismo archivo devuelve lo que haya,
-- de modo que se puede reanudar.
create function public.reserve_upload(
  p_owner uuid, p_project uuid, p_asset uuid, p_name text, p_bytes bigint, p_r2_key text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_plan public.plans;
  v_asset public.assets;
begin
  perform private.lock_account(p_owner);
  if not exists (select 1 from public.projects where owner_id = p_owner and id = p_project) then
    perform private.fail('project_not_found', 404);
  end if;

  select * into v_asset from public.assets where owner_id = p_owner and id = p_asset;
  if v_asset.status = 'rejected' then
    delete from public.assets where owner_id = p_owner and id = p_asset;
    v_asset := null;
  end if;
  if v_asset.id is not null then
    if v_asset.bytes <> p_bytes then perform private.fail('asset_mismatch', 409); end if;
  else
    v_plan := private.effective_plan(p_owner);
    if p_bytes > v_plan.max_file_bytes then perform private.fail('file_too_large', 413); end if;
    if private.storage_used(p_owner) + p_bytes > v_plan.storage_bytes then
      perform private.fail('storage_quota_exceeded', 403);
    end if;
    -- La cuota no frena a quien reserve miles de archivos de un byte.
    if (select count(*) from public.assets
        where owner_id = p_owner and status in ('reserved', 'uploading')) >= 100 then
      perform private.fail('too_many_uploads', 429);
    end if;
    insert into public.assets (owner_id, id, name, bytes, r2_key)
    values (p_owner, p_asset, p_name, p_bytes, p_r2_key) returning * into v_asset;
  end if;

  insert into public.project_assets (owner_id, project_id, asset_id)
  values (p_owner, p_project, p_asset) on conflict do nothing;
  return private.describe_asset(v_asset);
end $$;

-- Asocia la subida multiparte. Si dos peticiones la abrieron a la vez, ambas reciben la que quedó y la
-- otra debe cancelar la suya.
create function public.start_upload(p_owner uuid, p_asset uuid, p_upload_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update public.assets set status = 'uploading', upload_id = p_upload_id
  where owner_id = p_owner and id = p_asset and status = 'reserved';
  return public.read_asset(p_owner, p_asset);
end $$;

-- El objeto ya está en R2 con el tamaño reservado. Falta comprobar su contenido.
create function public.finish_upload(p_owner uuid, p_asset uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update public.assets set status = 'processing'
  where owner_id = p_owner and id = p_asset and status = 'uploading';
  return public.read_asset(p_owner, p_asset);
end $$;

-- Cancelación del usuario. No toca un archivo que ya se subió entero.
create function public.cancel_upload(p_owner uuid, p_asset uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.assets
  where owner_id = p_owner and id = p_asset and status in ('reserved', 'uploading');
  return found;
end $$;

create function public.expire_uploads() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  delete from public.assets asset using (
    select owner_id, id from public.assets
    where status in ('reserved', 'uploading') and upload_expires_at < now()
    limit 1000 for update skip locked
  ) expired
  where asset.owner_id = expired.owner_id and asset.id = expired.id;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- ───────────────────────────────────────────────────────────────────────── Análisis (worker)

-- Entrega el siguiente archivo por comprobar, reservado durante `p_lease_seconds`. `attempt` identifica
-- la reserva: si caduca y otro proceso lo recoge, el resultado del primero ya no se acepta.
create function public.claim_validation(p_lease_seconds integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_asset public.assets;
begin
  -- Un archivo que hace caer al proceso no puede volver a la cola para siempre.
  update public.assets set status = 'rejected', rejection = 'unverifiable'
  where status = 'processing' and attempts >= 5 and lease_until < now();

  select * into v_asset from public.assets
  where status = 'processing' and (lease_until is null or lease_until < now())
  order by created_at limit 1 for update skip locked;
  if v_asset.id is null then return null; end if;

  update public.assets set
    attempts = attempts + 1, lease_until = now() + make_interval(secs => p_lease_seconds)
  where owner_id = v_asset.owner_id and id = v_asset.id;
  return jsonb_build_object(
    'ownerId', v_asset.owner_id, 'assetId', v_asset.id, 'attempt', v_asset.attempts + 1,
    'key', v_asset.r2_key, 'bytes', v_asset.bytes,
    'maxMediaSeconds', (private.effective_plan(v_asset.owner_id)).max_media_seconds);
end $$;

create function public.accept_asset(
  p_owner uuid, p_asset uuid, p_attempt integer, p_content_type text, p_sha256 text, p_probe jsonb
) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.assets set
    status = 'ready', content_type = p_content_type, sha256 = p_sha256, probe = p_probe, lease_until = null
  where owner_id = p_owner and id = p_asset and status = 'processing' and attempts = p_attempt;
  return found;
end $$;

create function public.reject_asset(
  p_owner uuid, p_asset uuid, p_attempt integer, p_reason text
) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.assets set status = 'rejected', rejection = p_reason, lease_until = null
  where owner_id = p_owner and id = p_asset and status = 'processing' and attempts = p_attempt;
  return found;
end $$;

-- Las variantes las genera FRAMECUT, no el usuario: no descuentan de su cuota.
create function public.save_asset_variant(
  p_owner uuid, p_asset uuid, p_kind text, p_r2_key text, p_bytes bigint
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.assets where owner_id = p_owner and id = p_asset and status = 'ready' for key share
  ) then
    perform private.fail('asset_not_ready', 409);
  end if;
  insert into public.asset_variants (owner_id, asset_id, kind, r2_key, bytes)
  values (p_owner, p_asset, p_kind, p_r2_key, p_bytes)
  on conflict (owner_id, asset_id, kind) do update set
    r2_key = excluded.r2_key, bytes = excluded.bytes, created_at = now();
end $$;

-- ───────────────────────────────────────────────────────────────────────── Minutos de render

-- Conexión con la cola de renders: `p_reference` es el id del trabajo. Reservar va en la misma
-- transacción que lo encola; liquidar o devolver, en la misma que lo deja en un estado final. Un
-- reintento del mismo trabajo no vuelve a reservar.
create function public.reserve_render_seconds(p_owner uuid, p_reference uuid, p_seconds integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_plan public.plans;
begin
  perform private.lock_account(p_owner);
  if exists (
    select 1 from public.usage_ledger
    where owner_id = p_owner and reference = p_reference and kind = 'render_seconds'
  ) then
    return;
  end if;
  v_plan := private.effective_plan(p_owner);
  if p_seconds > v_plan.max_export_seconds then perform private.fail('export_too_long', 403); end if;
  if private.render_used(p_owner) + p_seconds > v_plan.render_seconds_per_month then
    perform private.fail('render_quota_exceeded', 403);
  end if;
  insert into public.usage_ledger (owner_id, kind, reason, amount, reference)
  values (p_owner, 'render_seconds', 'reserve', p_seconds, p_reference);
end $$;

create function private.close_render(p_owner uuid, p_reference uuid, p_reason text, p_seconds integer)
returns boolean
language plpgsql set search_path = '' as $$
begin
  -- Nunca se cobra más de lo reservado, que es lo que el usuario aceptó.
  insert into public.usage_ledger (owner_id, kind, reason, amount, reference, period)
  select owner_id, kind, p_reason, least(p_seconds - amount, 0), reference, period
  from public.usage_ledger
  where owner_id = p_owner and reference = p_reference
    and kind = 'render_seconds' and reason = 'reserve'
  on conflict do nothing;
  return found;
end $$;

create function public.settle_render_seconds(p_owner uuid, p_reference uuid, p_seconds integer)
returns boolean
language sql security definer set search_path = '' as $$
  select private.close_render(p_owner, p_reference, 'settle', greatest(p_seconds, 0))
$$;

create function public.release_render_seconds(p_owner uuid, p_reference uuid) returns boolean
language sql security definer set search_path = '' as $$
  select private.close_render(p_owner, p_reference, 'release', 0)
$$;

grant execute on function
  public.enqueue_storage_deletion(text, text),
  public.claim_storage_deletions(integer),
  public.finish_storage_deletion(text),
  public.account_usage(uuid),
  public.read_asset(uuid, uuid),
  public.reserve_upload(uuid, uuid, uuid, text, bigint, text),
  public.start_upload(uuid, uuid, text),
  public.finish_upload(uuid, uuid),
  public.cancel_upload(uuid, uuid),
  public.expire_uploads(),
  public.claim_validation(integer),
  public.accept_asset(uuid, uuid, integer, text, text, jsonb),
  public.reject_asset(uuid, uuid, integer, text),
  public.save_asset_variant(uuid, uuid, text, text, bigint),
  public.reserve_render_seconds(uuid, uuid, integer),
  public.settle_render_seconds(uuid, uuid, integer),
  public.release_render_seconds(uuid, uuid)
  to service_role;
