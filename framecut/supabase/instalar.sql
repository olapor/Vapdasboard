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

-- 20261227120000_social_connections.sql
-- Cuentas de redes sociales conectadas para publicar.
--
-- Los permisos van cifrados con una clave que solo tiene el servidor de la web: ni el usuario ni quien
-- lea la base de datos los puede usar. El usuario no tiene acceso a la tabla; el servidor le enseña el nombre.

create table public.social_connections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (user_id) on delete cascade,
  network text not null check (network in ('youtube', 'tiktok')),
  remote_id text not null check (char_length(remote_id) between 1 and 200),
  name text not null check (char_length(name) between 1 and 200),
  sealed text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Conectar otra vez la misma cuenta renueva su permiso.
  unique (owner_id, network, remote_id)
);

alter table public.social_connections enable row level security;
revoke all on public.social_connections from public, anon, authenticated;
grant select, insert, update, delete on public.social_connections to service_role;

-- 20261227130000_community.sql
-- Comunidad: votaciones «¿Cuál pinchas?» y recetas compartidas.
--
-- Ningún usuario lee estas tablas, ni siquiera sus filas: todo pasa por funciones que devuelven el alias
-- y un identificador público que solo sirve para bloquear. Nunca sale el identificador de la cuenta ni el
-- correo. No hay mensajes ni comentarios.

create table public.community_members (
  owner_id uuid primary key references public.profiles (user_id) on delete cascade,
  -- El único identificador que ven los demás. No es el de la cuenta.
  public_id uuid not null unique default gen_random_uuid(),
  -- Sin tildes ni otros alfabetos: dos alias que se ven iguales tienen que ser el mismo.
  alias text not null check (alias ~ '^[A-Za-z0-9][A-Za-z0-9._-]{2,23}$'),
  rules_accepted_at timestamptz not null default now(),
  -- Va aquí y no se cuenta en los votos: borrar una votación no debe cambiarlo.
  votes_since_poll integer not null default 0 check (votes_since_poll >= 0)
);
create unique index community_members_alias on public.community_members (lower(alias));

-- Tipo de una imagen por sus primeros bytes, o nulo si no es ninguna de las admitidas.
create function private.image_type(p_bytes bytea) returns text
language sql immutable set search_path = '' as $$
  select case
    when substring(p_bytes from 1 for 3) = '\xffd8ff'::bytea then 'image/jpeg'
    when substring(p_bytes from 1 for 4) = '\x52494646'::bytea
      and substring(p_bytes from 9 for 4) = '\x57454250'::bytea then 'image/webp'
  end
$$;

create table public.community_polls (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.community_members (owner_id) on delete cascade,
  kind text not null check (kind in ('titles', 'thumbnails')),
  question text not null
    check (char_length(btrim(question)) between 3 and 120 and question !~ '[[:cntrl:]]'),
  -- La lista de nichos es de la aplicación.
  niche text not null check (niche ~ '^[a-z-]{2,20}$'),
  option_a text check (char_length(btrim(option_a)) between 1 and 100 and option_a !~ '[[:cntrl:]]'),
  option_b text check (char_length(btrim(option_b)) between 1 and 100 and option_b !~ '[[:cntrl:]]'),
  created_at timestamptz not null default now(),
  -- Oculta por denuncias hasta que alguien la revise.
  hidden_at timestamptz,
  check (case kind
    when 'titles' then option_a is not null and option_b is not null
    else option_a is null and option_b is null end)
);
create index community_polls_owner on public.community_polls (owner_id, created_at desc);
create index community_polls_recent on public.community_polls (created_at desc) where hidden_at is null;

create table public.community_poll_images (
  poll_id uuid not null references public.community_polls (id) on delete cascade,
  option text not null check (option in ('a', 'b')),
  -- 150 KB: la aplicación la reduce antes de enviarla.
  bytes bytea not null check (octet_length(bytes) <= 153600 and private.image_type(bytes) is not null),
  primary key (poll_id, option)
);

create table public.community_votes (
  poll_id uuid not null references public.community_polls (id) on delete cascade,
  owner_id uuid not null references public.community_members (owner_id) on delete cascade,
  option text not null check (option in ('a', 'b')),
  created_at timestamptz not null default now(),
  primary key (poll_id, owner_id)
);
create index community_votes_owner on public.community_votes (owner_id);

create table public.community_recipes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.community_members (owner_id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 3 and 60 and name !~ '[[:cntrl:]]'),
  description text not null
    check (char_length(btrim(description)) between 3 and 200 and description !~ '[[:cntrl:]]'),
  -- El contenido lo valida la aplicación al guardar y otra vez al leer.
  recipe jsonb not null check (jsonb_typeof(recipe) = 'object' and octet_length(recipe::text) <= 2000),
  created_at timestamptz not null default now(),
  hidden_at timestamptz
);
create index community_recipes_owner on public.community_recipes (owner_id);
create index community_recipes_recent on public.community_recipes (created_at desc);

-- Una fila por persona: usarla diez veces cuenta una.
create table public.community_recipe_uses (
  recipe_id uuid not null references public.community_recipes (id) on delete cascade,
  owner_id uuid not null references public.community_members (owner_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (recipe_id, owner_id)
);
create index community_recipe_uses_owner on public.community_recipe_uses (owner_id);

create table public.community_reports (
  id bigint generated always as identity primary key,
  owner_id uuid not null references public.community_members (owner_id) on delete cascade,
  poll_id uuid references public.community_polls (id) on delete cascade,
  recipe_id uuid references public.community_recipes (id) on delete cascade,
  reason text not null
    check (reason in ('spam', 'disrespect', 'personal-data', 'minors', 'copied', 'other')),
  created_at timestamptz not null default now(),
  -- Ya revisada: no vuelve a contar para ocultar la publicación.
  resolved_at timestamptz,
  check (num_nonnulls(poll_id, recipe_id) = 1),
  unique (poll_id, owner_id),
  unique (recipe_id, owner_id)
);
create index community_reports_owner on public.community_reports (owner_id);

create table public.community_blocks (
  owner_id uuid not null references public.community_members (owner_id) on delete cascade,
  blocked_id uuid not null references public.community_members (owner_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, blocked_id),
  check (owner_id <> blocked_id)
);
create index community_blocks_blocked on public.community_blocks (blocked_id);

-- Lo hecho en las últimas 24 horas. Aparte de las publicaciones, para que borrarlas no devuelva el cupo.
create table public.community_activity (
  id bigint generated always as identity primary key,
  owner_id uuid not null references public.community_members (owner_id) on delete cascade,
  kind text not null check (kind in ('post', 'vote', 'report', 'block')),
  created_at timestamptz not null default now()
);
create index community_activity_recent on public.community_activity (owner_id, kind, created_at);

alter table public.community_members enable row level security;
alter table public.community_polls enable row level security;
alter table public.community_poll_images enable row level security;
alter table public.community_votes enable row level security;
alter table public.community_recipes enable row level security;
alter table public.community_recipe_uses enable row level security;
alter table public.community_reports enable row level security;
alter table public.community_blocks enable row level security;
alter table public.community_activity enable row level security;
revoke all on
  public.community_members, public.community_polls, public.community_poll_images,
  public.community_votes, public.community_recipes, public.community_recipe_uses,
  public.community_reports, public.community_blocks, public.community_activity
  from public, anon, authenticated, service_role;

-- ───────────────────────────────────────────────────────────────────────── Funciones internas

create function private.current_member() returns uuid
language plpgsql stable set search_path = '' as $$
declare
  v_owner uuid := private.current_account();
begin
  if not exists (select 1 from public.community_members where owner_id = v_owner) then
    perform private.fail('not_a_member', 403);
  end if;
  return v_owner;
end $$;

-- Pone en fila lo que hace un miembro, para que dos peticiones a la vez no se salten un límite.
create function private.lock_member() returns uuid
language plpgsql set search_path = '' as $$
declare
  v_owner uuid := private.current_member();
begin
  perform 1 from public.community_members where owner_id = v_owner for no key update;
  return v_owner;
end $$;

create function private.community_daily_limit(p_kind text) returns integer
language sql immutable set search_path = '' as $$
  select case p_kind when 'post' then 5 when 'vote' then 300 when 'report' then 20 when 'block' then 50 end
$$;

create function private.community_done_today(p_owner uuid, p_kind text) returns integer
language sql stable set search_path = '' as $$
  select count(*)::integer from public.community_activity
  where owner_id = p_owner and kind = p_kind and created_at > now() - interval '1 day'
$$;

-- Necesita el turno de `lock_member`.
create function private.count_activity(p_owner uuid, p_kind text) returns void
language plpgsql set search_path = '' as $$
begin
  if private.community_done_today(p_owner, p_kind) >= private.community_daily_limit(p_kind) then
    perform private.fail('daily_limit', 429);
  end if;
  delete from public.community_activity
  where owner_id = p_owner and created_at <= now() - interval '1 day';
  insert into public.community_activity (owner_id, kind) values (p_owner, p_kind);
end $$;

-- El bloqueo vale en los dos sentidos.
create function private.can_see(p_viewer uuid, p_author uuid, p_hidden_at timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select p_viewer = p_author or (p_hidden_at is null and not exists (
    select 1 from public.community_blocks
    where (owner_id = p_viewer and blocked_id = p_author)
      or (owner_id = p_author and blocked_id = p_viewer)))
$$;

create function private.votable_polls(p_owner uuid) returns setof public.community_polls
language sql stable set search_path = '' as $$
  select poll.* from public.community_polls poll
  where poll.owner_id <> p_owner
    and private.can_see(p_owner, poll.owner_id, poll.hidden_at)
    and not exists (
      select 1 from public.community_votes vote
      where vote.poll_id = poll.id and vote.owner_id = p_owner)
    and not exists (
      select 1 from public.community_reports report
      where report.poll_id = poll.id and report.owner_id = p_owner)
$$;

-- Votos que faltan para poder publicar: tres desde la última votación, salvo que no haya tres por votar.
create function private.votes_needed(p_owner uuid) returns integer
language sql stable set search_path = '' as $$
  select case
    when member.votes_since_poll >= 3 then 0
    when (select count(*) from (select 1 from private.votable_polls(p_owner) limit 3) pending) < 3 then 0
    else 3 - member.votes_since_poll end
  from public.community_members member where member.owner_id = p_owner
$$;

create function private.count_votes(p_poll uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'a', count(*) filter (where option = 'a'), 'b', count(*) filter (where option = 'b'))
  from public.community_votes where poll_id = p_poll
$$;

-- ───────────────────────────────────────────────────────────────────────── Miembros

create function public.community_join(p_alias text, p_accept_rules boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := private.current_account();
  v_alias text := btrim(p_alias);
begin
  if p_accept_rules is not true then perform private.fail('rules_not_accepted', 422); end if;
  if v_alias is null or v_alias !~ '^[A-Za-z0-9][A-Za-z0-9._-]{2,23}$' then
    perform private.fail('invalid_alias', 422);
  end if;
  perform private.lock_account(v_owner);
  if exists (select 1 from public.community_members where owner_id = v_owner) then
    perform private.fail('already_member', 409);
  end if;
  -- Ni el nombre del perfil ni la primera parte del correo: el alias lo ve cualquiera.
  if exists (
    select 1 from public.profiles
    where user_id = v_owner
      and regexp_replace(lower(display_name), '[\s._-]', '', 'g')
        = regexp_replace(lower(v_alias), '[._-]', '', 'g')
  ) or exists (
    select 1 from auth.users
    where id = v_owner and lower(split_part(email::text, '@', 1)) = lower(v_alias)
  ) then
    perform private.fail('alias_is_personal', 422);
  end if;
  -- Nombres con los que alguien se haría pasar por quien lleva la comunidad.
  if lower(v_alias) ~ '(framecut|^admin|^moderador|^moderator|^soporte|^support)' then
    perform private.fail('alias_taken', 409);
  end if;
  begin
    insert into public.community_members (owner_id, alias) values (v_owner, v_alias);
  exception when unique_violation then
    perform private.fail('alias_taken', 409);
  end;
end $$;

-- Lo que necesita la pantalla de quien ha entrado. `alias` es nulo si aún no se ha unido.
create function public.community_me() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_owner uuid := private.current_account();
begin
  return jsonb_build_object(
    'alias', (select alias from public.community_members where owner_id = v_owner),
    'votesNeeded', coalesce(private.votes_needed(v_owner), 0),
    'postsLeft', greatest(
      private.community_daily_limit('post') - private.community_done_today(v_owner, 'post'), 0),
    'blocked', (
      select coalesce(jsonb_agg(
        jsonb_build_object('id', member.public_id, 'alias', member.alias) order by lower(member.alias)), '[]')
      from public.community_blocks block
      join public.community_members member on member.owner_id = block.blocked_id
      where block.owner_id = v_owner));
end $$;

create function public.community_block(p_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := private.lock_member();
  v_blocked uuid;
begin
  select owner_id into v_blocked from public.community_members where public_id = p_member;
  if v_blocked is null or v_blocked = v_owner then perform private.fail('member_not_found', 404); end if;
  perform private.count_activity(v_owner, 'block');
  insert into public.community_blocks (owner_id, blocked_id) values (v_owner, v_blocked)
  on conflict do nothing;
end $$;

create function public.community_unblock(p_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := private.current_member();
begin
  delete from public.community_blocks block using public.community_members member
  where block.owner_id = v_owner and block.blocked_id = member.owner_id and member.public_id = p_member;
end $$;

-- ───────────────────────────────────────────────────────────────────────── Votaciones

-- Primero las que menos votos tienen, para que nadie se quede sin respuesta. No dice cuántos llevan.
create function public.community_polls_to_vote(p_niche text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_owner uuid := private.current_member();
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', poll.id, 'kind', poll.kind, 'question', poll.question, 'niche', poll.niche,
      'optionA', poll.option_a, 'optionB', poll.option_b,
      'author', jsonb_build_object('id', member.public_id, 'alias', member.alias)
    ) order by poll.votes, poll.created_at desc), '[]')
    from (
      select votable.*,
        (select count(*) from public.community_votes vote where vote.poll_id = votable.id) as votes
      from private.votable_polls(v_owner) votable
      where p_niche is null or votable.niche = p_niche
      order by votes, votable.created_at desc
      limit 10
    ) poll
    join public.community_members member on member.owner_id = poll.owner_id);
end $$;

create function public.community_vote(p_poll uuid, p_option text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := private.lock_member();
  v_poll public.community_polls;
begin
  if p_option is null or p_option not in ('a', 'b') then perform private.fail('invalid_request', 422); end if;
  -- Que no se borre mientras se vota.
  select * into v_poll from public.community_polls where id = p_poll for key share;
  if not found or not private.can_see(v_owner, v_poll.owner_id, v_poll.hidden_at) then
    perform private.fail('post_not_found', 404);
  end if;
  if v_poll.owner_id = v_owner then perform private.fail('own_post', 403); end if;
  if exists (select 1 from public.community_votes where poll_id = p_poll and owner_id = v_owner) then
    perform private.fail('already_voted', 409);
  end if;
  perform private.count_activity(v_owner, 'vote');
  insert into public.community_votes (poll_id, owner_id, option) values (p_poll, v_owner, p_option);
  update public.community_members set votes_since_poll = votes_since_poll + 1 where owner_id = v_owner;
  return private.count_votes(p_poll) || jsonb_build_object('mine', p_option);
end $$;

-- Solo para quien ya ha votado o es su autor.
create function public.community_poll_results(p_poll uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_owner uuid := private.current_member();
  v_poll public.community_polls;
  v_mine text;
begin
  select * into v_poll from public.community_polls where id = p_poll;
  if not found or not private.can_see(v_owner, v_poll.owner_id, v_poll.hidden_at) then
    perform private.fail('post_not_found', 404);
  end if;
  select option into v_mine from public.community_votes where poll_id = p_poll and owner_id = v_owner;
  if v_mine is null and v_poll.owner_id <> v_owner then perform private.fail('vote_first', 403); end if;
  return private.count_votes(p_poll) || jsonb_build_object('mine', v_mine);
end $$;

-- Las opciones son los dos títulos o las dos miniaturas en base64.
create function public.community_create_poll(
  p_kind text, p_question text, p_niche text, p_option_a text, p_option_b text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := private.lock_member();
  v_poll uuid;
begin
  if private.votes_needed(v_owner) > 0 then perform private.fail('votes_needed', 403); end if;
  perform private.count_activity(v_owner, 'post');
  begin
    if p_kind = 'thumbnails' then
      insert into public.community_polls (owner_id, kind, question, niche)
      values (v_owner, p_kind, btrim(p_question), p_niche) returning id into v_poll;
      insert into public.community_poll_images (poll_id, option, bytes)
      values (v_poll, 'a', decode(p_option_a, 'base64')), (v_poll, 'b', decode(p_option_b, 'base64'));
    else
      insert into public.community_polls (owner_id, kind, question, niche, option_a, option_b)
      values (v_owner, p_kind, btrim(p_question), p_niche, btrim(p_option_a), btrim(p_option_b))
      returning id into v_poll;
    end if;
  exception when data_exception or check_violation or not_null_violation then
    perform private.fail('invalid_request', 422);
  end;
  update public.community_members set votes_since_poll = 0 where owner_id = v_owner;
  return v_poll;
end $$;

create function public.community_my_polls() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_owner uuid := private.current_member();
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', poll.id, 'kind', poll.kind, 'question', poll.question, 'niche', poll.niche,
      'optionA', poll.option_a, 'optionB', poll.option_b,
      'hidden', poll.hidden_at is not null, 'votes', private.count_votes(poll.id)
    ) order by poll.created_at desc), '[]')
    from (
      select * from public.community_polls where owner_id = v_owner order by created_at desc limit 50
    ) poll);
end $$;

-- El tipo sale de los bytes guardados y no de lo que dijera quien la subió.
create function public.community_poll_image(p_poll uuid, p_option text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_owner uuid := private.current_member();
  v_bytes bytea;
begin
  select image.bytes into v_bytes
  from public.community_poll_images image
  join public.community_polls poll on poll.id = image.poll_id
  where image.poll_id = p_poll and image.option = p_option
    and private.can_see(v_owner, poll.owner_id, poll.hidden_at);
  if v_bytes is null then perform private.fail('post_not_found', 404); end if;
  return jsonb_build_object('type', private.image_type(v_bytes), 'data', encode(v_bytes, 'base64'));
end $$;

-- ───────────────────────────────────────────────────────────────────────── Recetas

create function public.community_share_recipe(p_name text, p_description text, p_recipe jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := private.lock_member();
  v_recipe uuid;
begin
  perform private.count_activity(v_owner, 'post');
  begin
    insert into public.community_recipes (owner_id, name, description, recipe)
    -- El titular y el usuario de sus redes son de cada cual: no se comparten aunque lleguen.
    values (v_owner, btrim(p_name), btrim(p_description), p_recipe || '{"title": "", "handle": ""}')
    returning id into v_recipe;
  exception when data_exception or check_violation or not_null_violation then
    perform private.fail('invalid_request', 422);
  end;
  return v_recipe;
end $$;

-- De la más nueva a la más antigua, de veinte en veinte. `p_before` es la fecha de la última recibida.
create function public.community_recipe_list(p_before timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_owner uuid := private.current_member();
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', recipe.id, 'name', recipe.name, 'description', recipe.description, 'recipe', recipe.recipe,
      'createdAt', recipe.created_at, 'mine', recipe.owner_id = v_owner,
      'hidden', recipe.hidden_at is not null,
      'uses', (select count(*) from public.community_recipe_uses used where used.recipe_id = recipe.id),
      'author', jsonb_build_object('id', member.public_id, 'alias', member.alias)
    ) order by recipe.created_at desc), '[]')
    from (
      select * from public.community_recipes candidate
      where (p_before is null or candidate.created_at < p_before)
        and private.can_see(v_owner, candidate.owner_id, candidate.hidden_at)
        and not exists (
          select 1 from public.community_reports report
          where report.recipe_id = candidate.id and report.owner_id = v_owner)
      order by candidate.created_at desc
      limit 20
    ) recipe
    join public.community_members member on member.owner_id = recipe.owner_id);
end $$;

-- Usar la propia no cuenta.
create function public.community_use_recipe(p_recipe uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := private.current_member();
begin
  insert into public.community_recipe_uses (recipe_id, owner_id)
  select id, v_owner from public.community_recipes
  where id = p_recipe and owner_id <> v_owner and private.can_see(v_owner, owner_id, hidden_at)
  on conflict do nothing;
end $$;

-- ───────────────────────────────────────────────────────────────────────── Denunciar y borrar

-- `p_kind` es `poll` o `recipe`. Con tres personas distintas, la publicación se oculta.
create function public.community_report(p_kind text, p_post uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := private.lock_member();
  v_poll uuid := case when p_kind = 'poll' then p_post end;
  v_recipe uuid := case when p_kind = 'recipe' then p_post end;
  v_author uuid;
  v_hidden timestamptz;
begin
  if p_reason is null
    or p_reason not in ('spam', 'disrespect', 'personal-data', 'minors', 'copied', 'other')
  then
    perform private.fail('invalid_request', 422);
  end if;
  -- El candado hace que tres denuncias a la vez se cuenten entre ellas.
  select owner_id, hidden_at into v_author, v_hidden
  from public.community_polls where id = v_poll for update;
  if v_author is null then
    select owner_id, hidden_at into v_author, v_hidden
    from public.community_recipes where id = v_recipe for update;
  end if;
  if v_author is null or not private.can_see(v_owner, v_author, v_hidden) then
    perform private.fail('post_not_found', 404);
  end if;
  if v_author = v_owner then perform private.fail('own_post', 403); end if;
  if exists (
    select 1 from public.community_reports
    where owner_id = v_owner and (poll_id = v_poll or recipe_id = v_recipe)
  ) then
    return;
  end if;
  perform private.count_activity(v_owner, 'report');
  insert into public.community_reports (owner_id, poll_id, recipe_id, reason)
  values (v_owner, v_poll, v_recipe, p_reason);
  if (
    select count(*) from public.community_reports
    where (poll_id = v_poll or recipe_id = v_recipe) and resolved_at is null
  ) >= 3 then
    update public.community_polls set hidden_at = now() where id = v_poll;
    update public.community_recipes set hidden_at = now() where id = v_recipe;
  end if;
end $$;

create function public.community_delete_post(p_kind text, p_post uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := private.current_member();
  v_deleted integer := 0;
begin
  if p_kind = 'poll' then
    delete from public.community_polls where id = p_post and owner_id = v_owner;
    get diagnostics v_deleted = row_count;
  elsif p_kind = 'recipe' then
    delete from public.community_recipes where id = p_post and owner_id = v_owner;
    get diagnostics v_deleted = row_count;
  end if;
  if v_deleted = 0 then perform private.fail('post_not_found', 404); end if;
end $$;

-- ───────────────────────────────────────────────────────────────────────── Revisión

-- Para el propietario, desde el SQL Editor:
--   select * from public.community_review_queue();
--   select public.community_review('poll', '<id>', true);   -- se queda
--   select public.community_review('poll', '<id>', false);  -- se borra
create function public.community_review_queue() returns table (
  kind text, id uuid, alias text, content text, reasons text[], hidden boolean, first_report timestamptz)
language sql stable security definer set search_path = '' as $$
  select
    case when report.poll_id is null then 'recipe' else 'poll' end,
    coalesce(report.poll_id, report.recipe_id),
    member.alias,
    coalesce(
      concat_ws(' | ', poll.question, poll.option_a, poll.option_b),
      concat_ws(' | ', recipe.name, recipe.description)),
    array_agg(report.reason order by report.created_at),
    coalesce(poll.hidden_at, recipe.hidden_at) is not null,
    min(report.created_at)
  from public.community_reports report
  left join public.community_polls poll on poll.id = report.poll_id
  left join public.community_recipes recipe on recipe.id = report.recipe_id
  join public.community_members member on member.owner_id = coalesce(poll.owner_id, recipe.owner_id)
  where report.resolved_at is null
  group by report.poll_id, report.recipe_id, member.alias, poll.id, recipe.id
  order by bool_or(report.reason = 'minors') desc, count(*) desc, min(report.created_at)
$$;

create function public.community_review(p_kind text, p_post uuid, p_keep boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_poll uuid := case when p_kind = 'poll' then p_post end;
  v_recipe uuid := case when p_kind = 'recipe' then p_post end;
begin
  if p_keep is null then perform private.fail('invalid_request', 422); end if;
  if p_keep then
    update public.community_reports set resolved_at = now()
    where (poll_id = v_poll or recipe_id = v_recipe) and resolved_at is null;
    update public.community_polls set hidden_at = null where id = v_poll;
    update public.community_recipes set hidden_at = null where id = v_recipe;
  else
    delete from public.community_polls where id = v_poll;
    delete from public.community_recipes where id = v_recipe;
  end if;
end $$;

grant execute on function
  public.community_join(text, boolean),
  public.community_me(),
  public.community_block(uuid),
  public.community_unblock(uuid),
  public.community_polls_to_vote(text),
  public.community_vote(uuid, text),
  public.community_poll_results(uuid),
  public.community_create_poll(text, text, text, text, text),
  public.community_my_polls(),
  public.community_poll_image(uuid, text),
  public.community_share_recipe(text, text, jsonb),
  public.community_recipe_list(timestamptz),
  public.community_use_recipe(uuid),
  public.community_report(text, uuid, text),
  public.community_delete_post(text, uuid)
  to authenticated;
grant execute on function
  public.community_review_queue(),
  public.community_review(text, uuid, boolean)
  to service_role;

-- 20261227190000_shop.sql
-- Tienda de contenidos digitales. El catálogo (nombre, precio) está en el código; aquí, lo que se paga:
-- el repositorio es público y el contenido no puede estar en él.

create table public.shop_files (
  product_id text not null,
  position smallint not null check (position > 0),
  kind text not null check (kind in ('lesson', 'download')),
  title text not null,
  -- Se puede leer sin comprar.
  sample boolean not null default false,
  file_name text check ((kind = 'download') = (file_name is not null)),
  -- HTML propio si es una lección; base64 si es una descarga.
  body text not null,
  primary key (product_id, position)
);
alter table public.shop_files enable row level security;
grant select on public.shop_files to service_role;

create table public.purchases (
  checkout_session_id text primary key check (checkout_session_id like 'cs\_%'),
  payment_intent_id text unique check (payment_intent_id like 'pi\_%'),
  owner_id uuid not null references public.profiles (user_id) on delete cascade,
  product_id text not null,
  amount_cents integer not null check (amount_cents >= 0),
  currency text not null,
  refunded_at timestamptz,
  created_at timestamptz not null default now()
);
create index purchases_owner on public.purchases (owner_id, product_id);
alter table public.purchases enable row level security;
create policy "Cada usuario ve sus compras" on public.purchases
  for select to authenticated using (owner_id = (select auth.uid()));
grant select on public.purchases to authenticated, service_role;

-- Repetir el mismo aviso no hace nada. El dueño sale del cliente de Stripe que fijó el servidor.
create function public.record_purchase(
  p_session_id text, p_payment_intent_id text, p_customer_id text, p_product_id text,
  p_amount_cents integer, p_currency text
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid;
begin
  select owner_id into v_owner from public.stripe_customers where stripe_customer_id = p_customer_id;
  if v_owner is null then perform private.fail('unknown_customer', 404); end if;
  insert into public.purchases
    (checkout_session_id, payment_intent_id, owner_id, product_id, amount_cents, currency)
  values (p_session_id, p_payment_intent_id, v_owner, p_product_id, p_amount_cents, p_currency)
  on conflict (checkout_session_id) do nothing;
  return found;
end $$;

create function public.refund_purchase(p_payment_intent_id text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.purchases set refunded_at = now()
  where payment_intent_id = p_payment_intent_id and refunded_at is null;
  return found;
end $$;

grant execute on function
  public.record_purchase(text, text, text, text, integer, text),
  public.refund_purchase(text)
  to service_role;

-- 20261228100000_ai_requests.sql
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

-- 20261228110000_orders.sql
-- Pedidos: lo que alguien quiere comprar o conectar mientras ese cobro o esa conexión no están encendidos.
-- No se cobra nada. El propietario los ve con `select * from private.pending_orders()` y los activa a mano.

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (user_id) on delete cascade,
  item text not null check (item ~ '^(plan|shop|channel):[a-z]{2,40}$'),
  -- Precio que vio al pedirlo. Nulo si no se vende.
  amount_cents integer check (amount_cents >= 0),
  created_at timestamptz not null default now(),
  handled_at timestamptz
);
-- Pulsar dos veces no hace dos pedidos.
create unique index orders_pending on public.orders (owner_id, item) where handled_at is null;
alter table public.orders enable row level security;
create policy "Cada usuario ve sus pedidos" on public.orders
  for select to authenticated using (owner_id = (select auth.uid()));
grant select on public.orders to authenticated, service_role;

create function public.request_order(p_owner uuid, p_item text, p_amount_cents integer) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.lock_account(p_owner);
  -- Sobra para todo lo que hay a la venta, y nadie llena la tabla.
  if (select count(*) from public.orders where owner_id = p_owner) >= 50 then
    perform private.fail('too_many_orders', 429);
  end if;
  insert into public.orders (owner_id, item, amount_cents) values (p_owner, p_item, p_amount_cents)
  on conflict (owner_id, item) where handled_at is null do nothing;
  return found;
end $$;
grant execute on function public.request_order(uuid, text, integer) to service_role;

create function private.pending_orders()
returns table (id uuid, email text, item text, euros numeric, created_at timestamptz)
language sql stable set search_path = '' as $$
  select o.id, u.email::text, o.item, o.amount_cents / 100.0, o.created_at
  from public.orders o join auth.users u on u.id = o.owner_id
  where o.handled_at is null order by o.created_at
$$;

-- Da lo pedido: un plan durante `p_days` días, o un producto para siempre. Un canal solo se marca como visto.
create function private.activate_order(p_id uuid, p_days integer default 31) returns text
language plpgsql set search_path = '' as $$
declare
  v_order public.orders;
  v_what text;
begin
  select * into v_order from public.orders where id = p_id and handled_at is null for update;
  if not found then return 'Ese pedido no existe o ya estaba activado'; end if;
  v_what := split_part(v_order.item, ':', 2);
  if v_order.item like 'plan:%' then
    insert into public.subscriptions (stripe_subscription_id, owner_id, plan_id, status,
      current_period_end, cancel_at_period_end, last_event_at, last_event_type)
    values ('sub_manual' || replace(p_id::text, '-', ''), v_order.owner_id, v_what, 'active',
      now() + make_interval(days => p_days), true, now(), 'manual');
  elsif v_order.item like 'shop:%' then
    insert into public.purchases (checkout_session_id, owner_id, product_id, amount_cents, currency)
    values ('cs_manual' || replace(p_id::text, '-', ''), v_order.owner_id, v_what,
      coalesce(v_order.amount_cents, 0), 'eur');
  end if;
  update public.orders set handled_at = now() where id = p_id;
  return 'Activado: ' || v_order.item;
end $$;
revoke all on function private.pending_orders(), private.activate_order(uuid, integer) from public;

-- 20261228180000_signup_rate.sql
-- Con el alta directa (sin correo de confirmación) las cuentas las crea el servidor, y a él Supabase no le pone
-- límite. Esto deja contarlas para frenar un alta masiva.
create function public.signups_last_hour() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from auth.users where created_at > now() - interval '1 hour'
$$;
revoke all on function public.signups_last_hour() from public, anon, authenticated;
grant execute on function public.signups_last_hour() to service_role;

-- 20261228200000_admin.sql
-- Panel del propietario. Cada función comprueba aquí que quien la usa es administrador: aunque la web se
-- equivocara, la base de datos no enseñaría ni cambiaría nada.
--
-- Se nombra a alguien desde el SQL Editor, por su identificador y no por su correo:
--   insert into private.admins (user_id) values ('…');
create table private.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Quién ha cambiado qué. Se queda aunque se borre la cuenta, sin su correo.
create table private.admin_log (
  id bigint generated always as identity primary key,
  admin_id uuid not null,
  user_id uuid,
  action text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);
create index admin_log_user on private.admin_log (user_id, id);

alter table public.orders add column outcome text check (outcome in ('activated', 'rejected'));

create function public.is_admin(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.admins where user_id = p_user)
$$;

create function private.require_admin(p_admin uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not public.is_admin(p_admin) then perform private.fail('not_found', 404); end if;
end $$;

create function public.admin_note(p_admin uuid, p_user uuid, p_action text, p_detail text default '')
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin(p_admin);
  insert into private.admin_log (admin_id, user_id, action, detail)
  values (p_admin, p_user, p_action, p_detail);
end $$;

create function private.has_paid_plan(p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select (private.effective_plan(p_user)).id <> 'free'
$$;

create function public.admin_overview(p_admin uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Europe/Madrid')::date;
begin
  perform private.require_admin(p_admin);
  return jsonb_build_object(
    'users', (select count(*) from auth.users),
    'active_week', (
      select count(*) from auth.users where last_sign_in_at > now() - interval '7 days'),
    'paying', (
      select count(distinct owner_id) from public.subscriptions
      where private.has_paid_plan(owner_id)),
    'pending_orders', (select count(*) from public.orders where handled_at is null),
    'reports', (select count(*) from public.community_review_queue()),
    'ai_used', (
      select count(*) from public.ai_requests
      where period = date_trunc('month', now() at time zone 'utc')::date),
    'ai_limit', (select requests_per_month from public.ai_limits),
    'days', (
      select jsonb_agg(jsonb_build_object('day', day::date, 'count', (
        select count(*) from auth.users
        where (created_at at time zone 'Europe/Madrid')::date = day::date)) order by day)
      from generate_series(v_today - 13, v_today, interval '1 day') day));
end $$;

create function public.admin_users(p_admin uuid, p_search text, p_offset integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_search text := lower(btrim(p_search));
begin
  perform private.require_admin(p_admin);
  return (
    with found as (
      select u.id, u.email, u.created_at, u.last_sign_in_at, p.display_name,
        coalesce(u.banned_until > now(), false) as blocked
      from auth.users u join public.profiles p on p.user_id = u.id
      -- `strpos` y no `like`: lo que se escribe no son comodines.
      where v_search = '' or strpos(lower(u.email), v_search) > 0
        or strpos(lower(coalesce(p.display_name, '')), v_search) > 0
    ), page as (
      select * from found order by created_at desc, id limit 30 offset greatest(p_offset, 0)
    )
    select jsonb_build_object(
      'total', (select count(*) from found),
      'users', coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'email', email, 'name', display_name, 'created_at', created_at,
        'last_sign_in_at', last_sign_in_at, 'blocked', blocked,
        'plan', (private.effective_plan(id)).id) order by created_at desc, id), '[]'))
    from page);
end $$;

create function public.admin_user(p_admin uuid, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin(p_admin);
  return (
    select jsonb_build_object(
      'id', u.id, 'email', u.email, 'name', p.display_name, 'created_at', u.created_at,
      'last_sign_in_at', u.last_sign_in_at,
      'blocked', coalesce(u.banned_until > now(), false),
      'admin', public.is_admin(u.id),
      'plan', (private.effective_plan(u.id)).id,
      'plan_until', (
        select max(current_period_end) from public.subscriptions
        where owner_id = u.id and plan_id = (private.effective_plan(u.id)).id
          and status in ('trialing', 'active', 'past_due')),
      'paid_by_card', exists (
        select 1 from public.subscriptions
        where owner_id = u.id and last_event_type <> 'manual'
          and status not in ('canceled', 'incomplete_expired')),
      'ai_used', private.ai_used(u.id),
      'ai_limit', (private.effective_plan(u.id)).ai_requests_per_month,
      'alias', (select alias from public.community_members where owner_id = u.id),
      'purchases', coalesce((
        select jsonb_agg(jsonb_build_object(
          'product', product_id, 'cents', amount_cents, 'created_at', created_at,
          'manual', starts_with(checkout_session_id, 'cs_manual')) order by created_at desc)
        from public.purchases where owner_id = u.id and refunded_at is null), '[]'),
      'orders', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', id, 'item', item, 'cents', amount_cents, 'created_at', created_at)
          order by created_at)
        from public.orders where owner_id = u.id and handled_at is null), '[]'),
      'log', coalesce((
        select jsonb_agg(jsonb_build_object(
          'action', action, 'detail', detail, 'created_at', created_at) order by id desc)
        from (select * from private.admin_log where user_id = u.id
              order by id desc limit 20) recent), '[]'))
    from auth.users u join public.profiles p on p.user_id = u.id where u.id = p_user);
end $$;

create function public.admin_orders(p_admin uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin(p_admin);
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', o.id, 'user_id', o.owner_id, 'email', u.email, 'item', o.item,
      'cents', o.amount_cents, 'created_at', o.created_at) order by o.created_at), '[]')
    from (select * from public.orders where handled_at is null
          order by created_at limit 100) o
    join auth.users u on u.id = o.owner_id);
end $$;

create function public.admin_handle_order(p_admin uuid, p_order uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  perform private.require_admin(p_admin);
  select * into v_order from public.orders where id = p_order and handled_at is null for update;
  if not found then perform private.fail('order_handled', 409); end if;
  if p_accept then perform private.activate_order(p_order); end if;
  update public.orders set handled_at = now(),
    outcome = case when p_accept then 'activated' else 'rejected' end
  where id = p_order;
  perform public.admin_note(p_admin, v_order.owner_id,
    case when p_accept then 'order_activated' else 'order_rejected' end, v_order.item);
end $$;

-- Cambia el plan puesto a mano. Uno pagado con tarjeta no se toca: se seguiría cobrando.
create function public.admin_set_plan(p_admin uuid, p_user uuid, p_plan text, p_days integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin(p_admin);
  perform private.lock_account(p_user);
  if p_plan is null or p_plan not in ('free', 'creator', 'pro', 'studio')
    or p_days is null or p_days not between 1 and 3660 then
    perform private.fail('invalid_request', 422);
  end if;
  if exists (select 1 from public.subscriptions where owner_id = p_user
      and last_event_type <> 'manual' and status not in ('canceled', 'incomplete_expired')) then
    perform private.fail('paid_by_card', 409);
  end if;
  delete from public.subscriptions where owner_id = p_user and last_event_type = 'manual';
  if p_plan <> 'free' then
    insert into public.subscriptions (stripe_subscription_id, owner_id, plan_id, status,
      current_period_end, cancel_at_period_end, last_event_at, last_event_type)
    values ('sub_manual' || replace(gen_random_uuid()::text, '-', ''), p_user, p_plan, 'active',
      now() + make_interval(days => p_days), true, now(), 'manual');
  end if;
  perform public.admin_note(p_admin, p_user, 'plan',
    case when p_plan = 'free' then p_plan else p_plan || ' · ' || p_days || ' días' end);
end $$;

create function public.admin_set_product(
  p_admin uuid, p_user uuid, p_product text, p_give boolean
) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin(p_admin);
  perform private.lock_account(p_user);
  if not exists (select 1 from public.shop_files where product_id = p_product) then
    perform private.fail('invalid_request', 422);
  end if;
  if p_give then
    if not exists (select 1 from public.purchases where owner_id = p_user
        and product_id = p_product and refunded_at is null) then
      insert into public.purchases
        (checkout_session_id, owner_id, product_id, amount_cents, currency)
      values ('cs_manual' || replace(gen_random_uuid()::text, '-', ''),
        p_user, p_product, 0, 'eur');
    end if;
  else
    delete from public.purchases where owner_id = p_user and product_id = p_product
      and starts_with(checkout_session_id, 'cs_manual');
    if not found then perform private.fail('paid_by_card', 409); end if;
  end if;
  perform public.admin_note(p_admin, p_user,
    case when p_give then 'product_given' else 'product_removed' end, p_product);
end $$;

create function public.admin_set_name(p_admin uuid, p_user uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin(p_admin);
  update public.profiles set display_name = nullif(btrim(p_name), '') where user_id = p_user;
  if not found then perform private.fail('account_not_found', 404); end if;
  perform public.admin_note(p_admin, p_user, 'name');
end $$;

create function public.admin_set_ai_limit(p_admin uuid, p_limit integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin(p_admin);
  if p_limit is null or p_limit not between 0 and 100000 then
    perform private.fail('invalid_request', 422);
  end if;
  update public.ai_limits set requests_per_month = p_limit where only_row;
  perform public.admin_note(p_admin, null, 'ai_limit', p_limit::text);
end $$;

-- Antes de bloquear, borrar o dar un enlace de acceso. A otro administrador, no.
create function public.admin_check_target(p_admin uuid, p_user uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_email text;
begin
  perform private.require_admin(p_admin);
  if public.is_admin(p_user) then perform private.fail('target_is_admin', 409); end if;
  select email into v_email from auth.users where id = p_user;
  if v_email is null then perform private.fail('account_not_found', 404); end if;
  return v_email;
end $$;

-- Lo dado a mano no se cobra, así que no impide borrar la cuenta. Una suscripción con tarjeta, sí.
create function public.admin_prepare_deletion(p_admin uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.admin_check_target(p_admin, p_user);
  if exists (select 1 from public.subscriptions where owner_id = p_user
      and last_event_type <> 'manual' and status not in ('canceled', 'incomplete_expired')) then
    perform private.fail('paid_by_card', 409);
  end if;
  delete from public.subscriptions where owner_id = p_user and last_event_type = 'manual';
end $$;

create function public.admin_reports(p_admin uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin(p_admin);
  return (select coalesce(jsonb_agg(to_jsonb(queue)), '[]')
          from public.community_review_queue() queue);
end $$;

create function public.admin_review(p_admin uuid, p_kind text, p_post uuid, p_keep boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin(p_admin);
  if p_kind is null or p_kind not in ('poll', 'recipe') then
    perform private.fail('invalid_request', 422);
  end if;
  perform public.community_review(p_kind, p_post, p_keep);
  perform public.admin_note(p_admin, null, case when p_keep then 'post_kept' else 'post_deleted' end,
    p_kind || ' ' || p_post);
end $$;

do $$
declare
  v_function regprocedure;
begin
  for v_function in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'admin\_%' or p.proname = 'is_admin')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
revoke all on private.admins, private.admin_log from public, anon, authenticated, service_role;
revoke all on function private.require_admin(uuid), private.has_paid_plan(uuid) from public;

commit;
