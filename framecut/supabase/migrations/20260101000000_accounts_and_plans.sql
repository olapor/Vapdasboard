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
