import type { User } from '@supabase/supabase-js';

/** Quien entró solo con Google no tiene contraseña que cambiar ni que pedirle. */
export const hasPassword = (user: User): boolean =>
  user.identities?.some(({ provider }) => provider === 'email') ?? false;
