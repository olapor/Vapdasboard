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
