import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import type { User } from '@supabase/supabase-js';
import { requireAccounts } from './cloud';
import { createSessionClient } from './supabase';

export const sessionClient = cache(async () => {
  const store = await cookies();
  return createSessionClient(requireAccounts(), {
    getAll: () => store.getAll(),
    setAll(changes) {
      try {
        for (const { name, value, options } of changes) store.set(name, value, options);
      } catch {
        // Una página no puede escribir cookies. `proxy.ts` ya ha renovado la sesión antes de llegar aquí.
      }
    },
  });
});

/**
 * Quien ha entrado, comprobado con el servicio de cuentas y no solo leyendo la cookie: una sesión cerrada
 * o una cuenta borrada dejan de valer al momento. Falla si el servicio no responde, para no confundir una
 * avería con que nadie haya entrado.
 */
export const currentUser = cache(async (): Promise<User | null> => {
  const { data, error } = await (await sessionClient()).auth.getUser();
  if (isAuthRetryableFetchError(error)) throw error;
  return data.user;
});
