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
