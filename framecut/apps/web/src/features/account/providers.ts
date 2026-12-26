import 'server-only';
import { z } from 'zod';
import { requireAccounts } from '@/server/cloud';

const settingsSchema = z.object({ external: z.object({ google: z.boolean() }) });
const LIFETIME_MS = 5 * 60 * 1000;

let known: { google: boolean; until: number } | undefined;

/** Se pregunta a Supabase: al activar Google en su panel, el botón aparece sin tocar nada aquí. */
export async function isGoogleEnabled(): Promise<boolean> {
  if (known && Date.now() < known.until) return known.google;
  const { database, publishableKey } = requireAccounts();
  try {
    const response = await fetch(new URL('/auth/v1/settings', database.url), {
      headers: { apikey: publishableKey },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    const { external } = settingsSchema.parse(await response.json());
    known = { google: external.google, until: Date.now() + LIFETIME_MS };
    return external.google;
  } catch (error) {
    console.error('No se pudo consultar la configuración de cuentas', error);
    return false;
  }
}
