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
