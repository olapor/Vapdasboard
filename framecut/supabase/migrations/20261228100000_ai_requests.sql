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
