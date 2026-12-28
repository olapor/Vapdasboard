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
