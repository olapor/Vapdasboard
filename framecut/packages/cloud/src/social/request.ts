import { CloudError } from '../database/rpc';
import type { SocialErrorCode } from './network';

const TIMEOUT_MS = 20_000;

export const socialError = (code: SocialErrorCode, status = 502) => new CloudError(code, status);

/** Lee la respuesta sin fiarse de que sea JSON, y nunca la escribe en el registro: puede llevar permisos. */
export async function request(
  fetcher: typeof fetch,
  url: URL | string,
  init: RequestInit,
): Promise<{ response: Response; body: unknown }> {
  const response = await fetcher(url, {
    ...init,
    redirect: 'manual',
    signal: init.signal ?? AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await response.text();
  try {
    return { response, body: text === '' ? null : (JSON.parse(text) as unknown) };
  } catch {
    return { response, body: null };
  }
}

export const form = (values: Record<string, string>): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(values).toString(),
});

/** Una dirección de subida viene de fuera: solo se usa si es de la propia red. */
export function assertHost(value: string, allowed: (host: string) => boolean, local: URL): string {
  const url = URL.parse(value);
  const test = url?.origin === local.origin;
  if (!url || !(test || (url.protocol === 'https:' && allowed(url.hostname)))) {
    throw socialError('social_rejected');
  }
  return url.href;
}
