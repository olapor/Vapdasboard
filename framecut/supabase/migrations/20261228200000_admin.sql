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
