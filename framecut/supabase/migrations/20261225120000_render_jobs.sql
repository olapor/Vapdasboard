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
