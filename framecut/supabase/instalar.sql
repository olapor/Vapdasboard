-- FRAMECUT: todas las tablas, para pegar una sola vez en el SQL Editor de Supabase.
-- Generado por supabase/generar-instalar.sh. Si algo falla, no se aplica nada.
begin;

-- 20260101000000_accounts_and_plans.sql
-- Cuentas, planes y facturación.
--
-- Convenciones de todas las migraciones:
--   · RLS activado en cada tabla. Sin política no hay acceso.
--   · Los clientes no escriben en las tablas: llaman a funciones que comprueban auth.uid().
--   · Las funciones de servidor reciben el dueño en `p_owner` y solo las ejecuta `service_role`.
--   · Un error previsto se lanza con private.fail(): el mensaje es un código estable y el SQLSTATE
--     `PTxyz` hace que PostgREST responda con el estado HTTP xyz.

-- Supabase concede por defecto acceso a los roles de su API en cada objeto nuevo de `public`. Se retira
-- antes de crear nada: lo que una migración no conceda expresamente queda cerrado.
alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges in schema public revoke all on functions from anon, authenticated, service_role;
-- El permiso de ejecución de PUBLIC es global: retirarlo solo en un esquema no tiene efecto.
alter default privileges revoke execute on functions from public;

-- Funciones internas. PostgREST no lo publica y ningún rol de la API puede entrar.
create schema private;
revoke all on schema private from public;

create function private.fail(p_code text, p_http_status integer) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = 'PT' || p_http_status, message = p_code;
end $$;

-- ───────────────────────────────────────────────────────────────────────── Planes

create table public.plans (
  id text primary key check (id in ('free', 'creator', 'pro', 'studio')),
  -- Con varias suscripciones vigentes, cuenta la de rango más alto.
  rank smallint not null unique,
  max_projects integer not null check (max_projects > 0),
  storage_bytes bigint not null check (storage_bytes > 0),
  -- 4 GiB y 6 horas son también los límites del editor en el dispositivo.
  max_file_bytes bigint not null check (max_file_bytes between 1 and 4294967296),
  max_media_seconds integer not null check (max_media_seconds between 1 and 21600),
  render_seconds_per_month integer not null check (render_seconds_per_month >= 0),
  max_export_seconds integer not null check (max_export_seconds > 0),
  -- Lado corto, para tratar igual un vídeo vertical que uno horizontal.
  max_export_short_side integer not null check (max_export_short_side > 0),
  provisional boolean not null default true
);

comment on column public.plans.provisional is
  'Verdadero mientras el propietario no haya confirmado los límites del plan.';

-- PROVISIONAL: cifras de trabajo para poder construir y probar. Las decide el propietario (D5).
insert into public.plans
  (id, rank, max_projects, storage_bytes, max_file_bytes, max_media_seconds,
   render_seconds_per_month, max_export_seconds, max_export_short_side)
values
  ('free',    0,    5, 2::bigint    << 30, 500::bigint << 20,  1800,    600,   600,  720),
  ('creator', 1,   50, 50::bigint   << 30, 2::bigint   << 30,  7200,   7200,  3600, 1080),
  ('pro',     2,  200, 200::bigint  << 30, 4::bigint   << 30, 14400,  36000,  7200, 2160),
  ('studio',  3, 1000, 1024::bigint << 30, 4::bigint   << 30, 21600, 144000, 14400, 2160);

alter table public.plans enable row level security;
create policy "Cualquier usuario con sesión consulta los planes" on public.plans
  for select to authenticated using (true);
grant select on public.plans to authenticated, service_role;

-- ───────────────────────────────────────────────────────────────────────── Perfiles

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(btrim(display_name)) between 1 and 80),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
create policy "Cada usuario ve su perfil" on public.profiles
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Cada usuario cambia su perfil" on public.profiles
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select on public.profiles to authenticated, service_role;
grant update (display_name) on public.profiles to authenticated;

create function private.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger create_profile after insert on auth.users
  for each row execute function private.create_profile();
insert into public.profiles (user_id) select id from auth.users on conflict do nothing;

-- Pone en fila las operaciones de una cuenta que dependen de una suma (cuotas, número de proyectos) o
-- que deciden si un archivo sigue en uso. Con el nivel READ COMMITTED, cada instrucción posterior ve ya
-- lo que confirmó quien tenía el turno.
create function private.lock_account(p_owner uuid) returns void
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.profiles where user_id = p_owner for no key update;
  if not found then perform private.fail('account_not_found', 404); end if;
end $$;

create function private.current_account() returns uuid
language plpgsql stable set search_path = '' as $$
declare
  v_owner uuid := (select auth.uid());
begin
  if v_owner is null then perform private.fail('not_authenticated', 401); end if;
  return v_owner;
end $$;

-- ───────────────────────────────────────────────────────────────────────── Suscripciones

-- La relación entre cliente de Stripe y cuenta la fija el servidor antes de abrir el pago: el dueño de
-- una suscripción nunca se deduce de datos que viajen por el navegador.
create table public.stripe_customers (
  owner_id uuid primary key references public.profiles (user_id) on delete cascade,
  stripe_customer_id text not null unique check (stripe_customer_id like 'cus\_%'),
  created_at timestamptz not null default now()
);

alter table public.stripe_customers enable row level security;
grant select on public.stripe_customers to service_role;

-- Una fila por suscripción de Stripe, y no por cuenta: un intento de pago fallido o una suscripción
-- antigua que termina no debe pisar a la vigente.
create table public.subscriptions (
  stripe_subscription_id text primary key check (stripe_subscription_id like 'sub\_%'),
  owner_id uuid not null references public.profiles (user_id) on delete cascade,
  plan_id text not null references public.plans (id),
  status text not null check (status in (
    'incomplete', 'incomplete_expired', 'trialing', 'active', 'past_due', 'canceled', 'unpaid', 'paused')),
  current_period_end timestamptz not null,
  cancel_at_period_end boolean not null,
  last_event_at timestamptz not null,
  last_event_type text not null,
  updated_at timestamptz not null default now()
);
create index subscriptions_owner on public.subscriptions (owner_id);

alter table public.subscriptions enable row level security;
create policy "Cada usuario ve sus suscripciones" on public.subscriptions
  for select to authenticated using (owner_id = (select auth.uid()));
grant select on public.subscriptions to authenticated, service_role;

-- No guarda el contenido del evento, que lleva datos personales: basta con saber que se procesó.
create table public.stripe_events (
  event_id text primary key check (event_id like 'evt\_%'),
  type text not null,
  created_at timestamptz not null,
  outcome text not null check (outcome in ('applied', 'stale', 'ignored')),
  received_at timestamptz not null default now()
);

alter table public.stripe_events enable row level security;
grant select on public.stripe_events to service_role;

-- Plan que se aplica ahora mismo. `resolvePlan` (packages/cloud) calcula lo mismo para la interfaz y una
-- prueba compara ambos. Los tres días de margen cubren un webhook de renovación que llega tarde.
create function private.effective_plan(p_owner uuid) returns public.plans
language sql stable set search_path = '' as $$
  select plan.* from public.plans plan
  where plan.id = 'free' or exists (
    select 1 from public.subscriptions subscription
    where subscription.owner_id = p_owner
      and subscription.plan_id = plan.id
      and subscription.status in ('trialing', 'active', 'past_due')
      and now() < subscription.current_period_end + interval '3 days')
  order by plan.rank desc
  limit 1
$$;

create function public.link_stripe_customer(p_owner uuid, p_customer_id text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_customer text;
begin
  perform private.lock_account(p_owner);
  insert into public.stripe_customers (owner_id, stripe_customer_id)
  values (p_owner, p_customer_id) on conflict (owner_id) do nothing;
  -- Con dos pagos abiertos a la vez manda el primero, y quien llama sabe cuál es.
  select stripe_customer_id into v_customer from public.stripe_customers where owner_id = p_owner;
  return v_customer;
end $$;

-- Único punto por el que cambia un plan. Devuelve:
--   applied    el estado se ha guardado
--   duplicate  ese evento ya se había procesado
--   stale      hay guardado un estado posterior
--   ignored    baja de una cuenta que ya no existe
--   ambiguous  dos cambios distintos en el mismo segundo, que es la precisión de Stripe. No se guarda
--              nada: hay que consultar la suscripción a Stripe y repetir con p_authoritative.
create function public.apply_subscription_event(
  p_event_id text,
  p_event_type text,
  p_event_at timestamptz,
  p_customer_id text,
  p_subscription_id text,
  p_plan_id text,
  p_status text,
  p_period_end timestamptz,
  p_cancel_at_period_end boolean,
  p_authoritative boolean default false
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order constant text[] := array[
    'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'];
  v_final constant text[] := array['canceled', 'incomplete_expired'];
  v_owner uuid;
  v_stored public.subscriptions;
  v_outcome text := 'applied';
begin
  -- Si otra petición está procesando el mismo evento, el candado espera a que termine.
  perform pg_advisory_xact_lock(hashtextextended(p_event_id, 0));
  if exists (select 1 from public.stripe_events where event_id = p_event_id) then
    return 'duplicate';
  end if;

  select owner_id into v_owner from public.stripe_customers where stripe_customer_id = p_customer_id;
  if v_owner is null then
    -- Falla para que Stripe lo reintente, salvo la baja que sigue a borrar una cuenta.
    if p_status <> all (v_final) then perform private.fail('unknown_customer', 404); end if;
    v_outcome := 'ignored';
  else
    perform private.lock_account(v_owner);
    select * into v_stored from public.subscriptions where stripe_subscription_id = p_subscription_id;
    if found then
      if v_stored.owner_id <> v_owner then perform private.fail('subscription_mismatch', 409); end if;
      if v_stored.status = any (v_final) and p_status <> all (v_final) then
        v_outcome := 'stale'; -- Una suscripción terminada no revive: Stripe crea otra.
      elsif p_event_at < v_stored.last_event_at then
        v_outcome := 'stale';
      elsif p_event_at = v_stored.last_event_at and not p_authoritative then
        if array_position(v_order, p_event_type) < array_position(v_order, v_stored.last_event_type) then
          v_outcome := 'stale';
        elsif p_event_type = v_stored.last_event_type and
          (p_plan_id, p_status, p_period_end, p_cancel_at_period_end) is distinct from
          (v_stored.plan_id, v_stored.status, v_stored.current_period_end, v_stored.cancel_at_period_end)
        then
          return 'ambiguous';
        end if;
      end if;
    end if;
  end if;

  if v_outcome = 'applied' then
    insert into public.subscriptions
      (stripe_subscription_id, owner_id, plan_id, status, current_period_end, cancel_at_period_end,
       last_event_at, last_event_type)
    values
      (p_subscription_id, v_owner, p_plan_id, p_status, p_period_end, p_cancel_at_period_end,
       p_event_at, p_event_type)
    on conflict (stripe_subscription_id) do update set
      plan_id = excluded.plan_id,
      status = excluded.status,
      current_period_end = excluded.current_period_end,
      cancel_at_period_end = excluded.cancel_at_period_end,
      last_event_at = excluded.last_event_at,
      last_event_type = excluded.last_event_type,
      updated_at = now();
  end if;
  insert into public.stripe_events (event_id, type, created_at, outcome)
  values (p_event_id, p_event_type, p_event_at, v_outcome);
  return v_outcome;
end $$;

-- Borrar la cuenta borraría también el único dato que permite dejar de cobrarle: antes hay que cancelar.
create function private.require_no_live_subscription() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.subscriptions
    where owner_id = old.user_id and status not in ('canceled', 'incomplete_expired')
  ) then
    perform private.fail('subscription_still_active', 409);
  end if;
  return old;
end $$;

create trigger require_no_live_subscription before delete on public.profiles
  for each row execute function private.require_no_live_subscription();

grant execute on function
  public.link_stripe_customer(uuid, text),
  public.apply_subscription_event(
    text, text, timestamptz, text, text, text, text, timestamptz, boolean, boolean)
  to service_role;

-- 20260101000100_projects.sql
-- Proyectos en la nube. Cumple el contrato `ProjectRepository` de la aplicación web.
--
-- Los identificadores los genera el navegador, así que solo son únicos dentro de una cuenta: la clave
-- es (dueño, id). De ese modo nadie puede ocupar ni sondear el identificador de otro, y las claves
-- ajenas compuestas hacen imposible relacionar filas de dos dueños.

create table public.projects (
  owner_id uuid not null references public.profiles (user_id) on delete cascade,
  id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  -- Resumen para el listado, copiado del documento en cada guardado.
  width integer not null check (width between 16 and 7680),
  height integer not null check (height between 16 and 7680),
  frame_rate_num integer not null check (frame_rate_num > 0),
  frame_rate_den integer not null check (frame_rate_den > 0),
  background text not null check (background ~ '^#[0-9a-f]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, id)
);
create index projects_recent on public.projects (owner_id, updated_at desc);

create table public.project_documents (
  owner_id uuid not null,
  project_id uuid not null,
  revision integer not null check (revision > 0),
  document jsonb not null check (jsonb_typeof(document) = 'object'),
  saved_at timestamptz not null default now(),
  primary key (owner_id, project_id),
  foreign key (owner_id, project_id) references public.projects (owner_id, id) on delete cascade
);

create table public.project_versions (
  owner_id uuid not null,
  project_id uuid not null,
  revision integer not null,
  document jsonb not null,
  saved_at timestamptz not null,
  primary key (owner_id, project_id, revision),
  foreign key (owner_id, project_id) references public.projects (owner_id, id) on delete cascade
);

alter table public.projects enable row level security;
alter table public.project_documents enable row level security;
alter table public.project_versions enable row level security;
create policy "Cada usuario ve sus proyectos" on public.projects
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Cada usuario ve sus documentos" on public.project_documents
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Cada usuario ve sus versiones" on public.project_versions
  for select to authenticated using (owner_id = (select auth.uid()));
grant select on public.projects, public.project_documents, public.project_versions
  to authenticated, service_role;

-- La validación completa del documento es la de `parseProjectDocument`, que se repite al abrirlo y al
-- renderizarlo. Aquí se comprueba lo que la base de datos necesita para no guardar algo inservible.
create function private.check_document(p_document jsonb) returns uuid
language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p_document) is distinct from 'object'
    or jsonb_typeof(p_document -> 'assets') is distinct from 'object'
    or jsonb_typeof(p_document -> 'tracks') is distinct from 'array'
    or jsonb_typeof(p_document -> 'schemaVersion') is distinct from 'number'
    or coalesce(p_document ->> 'id', '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  then
    perform private.fail('invalid_document', 422);
  end if;
  if octet_length(p_document::text) > 8 * 1024 * 1024 then
    perform private.fail('document_too_large', 413);
  end if;
  return (p_document ->> 'id')::uuid;
end $$;

create function private.write_summary(p_owner uuid, p_project uuid, p_document jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  insert into public.projects
    (owner_id, id, name, width, height, frame_rate_num, frame_rate_den, background)
  values (
    p_owner, p_project,
    p_document ->> 'name',
    (p_document #>> '{settings,width}')::integer,
    (p_document #>> '{settings,height}')::integer,
    (p_document #>> '{settings,frameRate,num}')::integer,
    (p_document #>> '{settings,frameRate,den}')::integer,
    p_document #>> '{settings,background}')
  on conflict (owner_id, id) do update set
    name = excluded.name,
    width = excluded.width,
    height = excluded.height,
    frame_rate_num = excluded.frame_rate_num,
    frame_rate_den = excluded.frame_rate_den,
    background = excluded.background,
    updated_at = now();
exception
  when data_exception or check_violation or not_null_violation then
    perform private.fail('invalid_document', 422);
end $$;

-- Copia para recuperación: como mucho una cada diez minutos de trabajo. Se conservan las diez últimas y,
-- de los últimos treinta días, la última de cada día.
create function private.keep_version(p_stored public.project_documents) returns void
language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.project_versions
    where owner_id = p_stored.owner_id and project_id = p_stored.project_id
      and saved_at > p_stored.saved_at - interval '10 minutes'
  ) then
    return;
  end if;
  insert into public.project_versions (owner_id, project_id, revision, document, saved_at)
  values (p_stored.owner_id, p_stored.project_id, p_stored.revision, p_stored.document, p_stored.saved_at);

  delete from public.project_versions version
  using (
    select revision, saved_at,
      row_number() over (order by revision desc) as age,
      row_number() over (
        partition by (saved_at at time zone 'utc')::date order by revision desc) as age_in_day
    from public.project_versions
    where owner_id = p_stored.owner_id and project_id = p_stored.project_id
  ) ranked
  where version.owner_id = p_stored.owner_id and version.project_id = p_stored.project_id
    and version.revision = ranked.revision
    and ranked.age > 10
    and (ranked.age_in_day > 1 or ranked.saved_at < now() - interval '30 days');
end $$;

-- 20260101000200_media_and_usage.sql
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

-- 20261225120000_render_jobs.sql
-- Cola de exportación en servidor. Solo escribe en ella el servidor; cada usuario puede leer lo suyo.
--
--   queued ──► running ──► succeeded
--     ▲  │        ├──────► failed
--     │  │        └──► (fallo pasajero, worker caído o apagado) ──► queued
--     └──┼────────────────────────────────────────────────────────┘
--        └──────────────► canceled ◄── running

create table public.render_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,

  status text not null default 'queued',
  -- De 0 a 1.
  progress real not null default 0,
  -- Veces que un worker lo ha empezado. Apagar el worker con orden no cuenta.
  attempts smallint not null default 0,
  max_attempts smallint not null default 3,

  -- Copia del proyecto: seguir editando no altera una exportación en curso.
  document jsonb not null,
  settings jsonb not null,

  -- Solo un código. El detalle queda en los registros del servidor.
  error_code text,
  output_key text,
  output_bytes bigint,

  -- Antes de esta hora no se toca. Es la espera entre reintentos.
  run_after timestamptz not null default now(),
  -- Reserva del worker que lo tiene. La clave cambia en cada intento: sin ella no se puede escribir.
  lease_token uuid,
  lease_expires_at timestamptz,

  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,

  constraint render_jobs_status_known
    check (status in ('queued', 'running', 'succeeded', 'failed', 'canceled')),
  constraint render_jobs_progress_range check (progress between 0 and 1),
  constraint render_jobs_attempts_range
    check (max_attempts between 1 and 10 and attempts between 0 and max_attempts),
  constraint render_jobs_document_object check (jsonb_typeof(document) = 'object'),
  constraint render_jobs_settings_object check (jsonb_typeof(settings) = 'object'),
  constraint render_jobs_error_code_format check (error_code ~ '^[a-z][a-z-]{0,39}$'),
  constraint render_jobs_output_bytes_positive check (output_bytes > 0),
  -- Cada estado lleva sus datos y ninguno más.
  constraint render_jobs_leased_while_running check (
    (status = 'running') = (lease_token is not null)
    and (status = 'running') = (lease_expires_at is not null)
  ),
  constraint render_jobs_output_when_succeeded check (
    (status = 'succeeded') = (output_key is not null)
    and (status = 'succeeded') = (output_bytes is not null)
  ),
  constraint render_jobs_error_when_failed check ((status = 'failed') = (error_code is not null)),
  constraint render_jobs_finished_when_final check (
    (status in ('succeeded', 'failed', 'canceled')) = (finished_at is not null)
  )
);

create index render_jobs_pending on public.render_jobs (run_after, created_at)
  where status = 'queued';
create index render_jobs_leases on public.render_jobs (lease_expires_at)
  where status = 'running';
create index render_jobs_by_owner on public.render_jobs (owner_id, created_at desc);

alter table public.render_jobs enable row level security;

-- Supabase concede todo a estos papeles en las tablas nuevas y deja que RLS filtre. Aquí no hay
-- permiso de escritura que filtrar, y la reserva del worker no es asunto del usuario.
revoke all on public.render_jobs from public, anon, authenticated;
grant select (
  id, owner_id, status, progress, attempts, max_attempts, settings, error_code, output_bytes,
  created_at, started_at, finished_at
) on public.render_jobs to authenticated;
grant select, insert, update, delete on public.render_jobs to service_role;

create policy render_jobs_owner_reads on public.render_jobs
  for select to authenticated
  using ((select auth.uid()) = owner_id);

-- 20261226120000_validation_without_hash.sql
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

-- 20261227120000_ai_requests.sql
-- Funciones con IA: quién puede usarlas, cuántas veces al mes y cuántas entre todos.
--
-- Cada uso se reserva antes de llamar a la API y se cierra después. Aquí no se guarda ningún texto.

-- PROVISIONAL, como el resto de límites (D5). El plan gratuito no las tiene, y no se puede cambiar por error.
alter table public.plans
  add column ai_requests_per_month integer not null default 0 check (ai_requests_per_month >= 0),
  add constraint plans_free_has_no_ai check (id <> 'free' or ai_requests_per_month = 0);
update public.plans set ai_requests_per_month = 30 where id = 'creator';
update public.plans set ai_requests_per_month = 100 where id = 'pro';
update public.plans set ai_requests_per_month = 200 where id = 'studio';

-- Tope entre todas las cuentas: es lo que limita el gasto del propietario. Con cero, nadie puede usarlas.
create table public.ai_limits (
  only_row boolean primary key default true check (only_row),
  requests_per_month integer not null check (requests_per_month >= 0)
);
insert into public.ai_limits (requests_per_month) values (500);

alter table public.ai_limits enable row level security;
grant select on public.ai_limits to service_role;

-- reserved   en marcha, o interrumpida: puede haberse cobrado, así que cuenta
-- done       con resultado
-- wasted     cobrada por la API sin dar un resultado que sirva: no cuenta a la persona, sí al tope
-- Una llamada que la API rechaza sin cobrar no deja fila.
create table public.ai_requests (
  id uuid primary key default gen_random_uuid(),
  -- Sin dueño si se borra la cuenta: el gasto de ese mes ya se ha hecho y sigue contando en el tope.
  owner_id uuid references public.profiles (user_id) on delete set null,
  kind text not null check (kind in ('publish', 'fix', 'translate', 'moments')),
  status text not null default 'reserved' check (status in ('reserved', 'done', 'wasted')),
  -- Mes natural en UTC.
  period date not null default date_trunc('month', now() at time zone 'utc')::date,
  created_at timestamptz not null default now()
);
create index ai_requests_period on public.ai_requests (period, owner_id, status);
create index ai_requests_owner on public.ai_requests (owner_id);

alter table public.ai_requests enable row level security;
grant select on public.ai_requests to service_role;

create function private.ai_used(p_owner uuid) returns integer
language sql stable set search_path = '' as $$
  select count(*)::integer from public.ai_requests
  where owner_id = p_owner and status <> 'wasted'
    and period = date_trunc('month', now() at time zone 'utc')::date
$$;

create function public.ai_status(p_owner uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'used', private.ai_used(p_owner),
    'limit', (private.effective_plan(p_owner)).ai_requests_per_month,
    'plans', (
      select jsonb_agg(jsonb_build_object('id', id, 'limit', ai_requests_per_month) order by rank)
      from public.plans where ai_requests_per_month > 0))
$$;

-- Aparta un uso. Falla si el plan no los incluye o si se ha llegado a cualquiera de los límites.
create function public.reserve_ai_request(p_owner uuid, p_kind text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_period date := date_trunc('month', now() at time zone 'utc')::date;
  v_limit integer;
  v_global integer;
  v_used integer;
  v_id uuid;
begin
  perform private.lock_account(p_owner);
  v_limit := (private.effective_plan(p_owner)).ai_requests_per_month;
  if v_limit = 0 then perform private.fail('ai_plan_required', 403); end if;

  -- Pone en fila las reservas de todas las cuentas: el tope global también es una suma.
  select requests_per_month into v_global from public.ai_limits for no key update;

  v_used := private.ai_used(p_owner);
  if v_used >= v_limit then perform private.fail('ai_quota_exceeded', 403); end if;
  -- Los intentos sin resultado no gastan los usos de la persona, pero cuestan: tampoco son infinitos.
  if (select count(*) from public.ai_requests
      where owner_id = p_owner and period = v_period) >= 2 * v_limit then
    perform private.fail('ai_quota_exceeded', 403);
  end if;
  if (select count(*) from public.ai_requests
      where owner_id = p_owner and status = 'reserved'
        and created_at > now() - interval '3 minutes') >= 2 then
    perform private.fail('ai_busy', 429);
  end if;
  if (select count(*) from public.ai_requests where period = v_period) >= coalesce(v_global, 0) then
    perform private.fail('ai_global_limit', 503);
  end if;

  insert into public.ai_requests (owner_id, kind) values (p_owner, p_kind) returning id into v_id;
  return jsonb_build_object('id', v_id, 'used', v_used + 1, 'limit', v_limit);
end $$;

-- Cierra una reserva, una sola vez. `released` la borra: la API no llegó a cobrarla.
create function public.close_ai_request(p_owner uuid, p_request uuid, p_outcome text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_outcome = 'released' then
    delete from public.ai_requests
    where id = p_request and owner_id = p_owner and status = 'reserved';
  elsif p_outcome in ('done', 'wasted') then
    update public.ai_requests set status = p_outcome
    where id = p_request and owner_id = p_owner and status = 'reserved';
  else
    perform private.fail('invalid_outcome', 422);
  end if;
  return found;
end $$;

grant execute on function
  public.ai_status(uuid),
  public.reserve_ai_request(uuid, text),
  public.close_ai_request(uuid, uuid, text)
  to service_role;

commit;
