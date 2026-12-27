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
