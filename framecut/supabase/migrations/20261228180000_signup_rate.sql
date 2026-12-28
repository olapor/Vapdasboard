-- Con el alta directa (sin correo de confirmación) las cuentas las crea el servidor, y a él Supabase no le pone
-- límite. Esto deja contarlas para frenar un alta masiva.
create function public.signups_last_hour() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from auth.users where created_at > now() - interval '1 hour'
$$;
revoke all on function public.signups_last_hour() from public, anon, authenticated;
grant execute on function public.signups_last_hour() to service_role;
