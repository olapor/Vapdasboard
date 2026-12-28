import 'server-only';
import { z } from 'zod';
import { requireAccounts } from '@/server/cloud';

const settingsSchema = z.object({
  external: z.object({ google: z.boolean() }),
  passkeys_enabled: z.boolean().default(false),
});
const LIFETIME_MS = 5 * 60 * 1000;

interface Methods {
  google: boolean;
  passkeys: boolean;
}
let known: (Methods & { until: number }) | undefined;

/** Se pregunta a Supabase: al activar Google o las llaves de acceso en su panel, el botón aparece sin tocar nada aquí. */
export async function signInMethods(): Promise<Methods> {
  if (known && Date.now() < known.until) return known;
  const { database, publishableKey } = requireAccounts();
  try {
    const response = await fetch(new URL('/auth/v1/settings', database.url), {
      headers: { apikey: publishableKey },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    const { external, passkeys_enabled: passkeys } = settingsSchema.parse(await response.json());
    known = { google: external.google, passkeys, until: Date.now() + LIFETIME_MS };
    return known;
  } catch (error) {
    console.error('No se pudo consultar la configuración de cuentas', error);
    return { google: false, passkeys: false };
  }
}
