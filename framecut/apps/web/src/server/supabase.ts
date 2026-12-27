import 'server-only';
import { createServerClient } from '@supabase/ssr';
import type { CookieMethodsServer } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import type { AccountsConfig } from '@framecut/cloud';
import { requireAccounts } from './cloud';

export const SESSION_COOKIE = 'framecut-sesion';
const TIMEOUT_MS = 15_000;

const timedFetch: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(TIMEOUT_MS) });

/**
 * Cliente con la sesión de quien hace la petición. La cookie no la puede leer JavaScript: el navegador
 * nunca habla con Supabase, solo con este servidor.
 */
export function createSessionClient(accounts: AccountsConfig, cookies: CookieMethodsServer) {
  return createServerClient(accounts.database.url, accounts.publishableKey, {
    cookies,
    auth: { experimental: { passkey: true } },
    cookieOptions: {
      name: SESSION_COOKIE,
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: accounts.siteUrl.startsWith('https:'),
    },
    global: { fetch: timedFetch },
  });
}

const stateless = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: timedFetch },
};

/** Sin sesión. Sirve para comprobar una contraseña sin tocar la sesión abierta. */
export function createAnonymousClient() {
  const { database, publishableKey } = requireAccounts();
  return createClient(database.url, publishableKey, stateless);
}

/** Con la clave de servidor: se salta los permisos de cada usuario. */
export function createAdminClient() {
  const { url, secretKey } = requireAccounts().database;
  return createClient(url, secretKey, stateless);
}
