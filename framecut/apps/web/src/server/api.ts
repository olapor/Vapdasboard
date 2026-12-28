import 'server-only';
import { CloudError, toCloudError } from '@framecut/cloud';
import { z } from 'zod';
import { ACCOUNT_HEADER } from '@/data/cloud-types';
import { readLimited } from './body';
import { cloudConfig } from './cloud';
import { currentUser } from './session';

const headers = { 'cache-control': 'private, no-store' };

export const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });

/**
 * Envuelve cada operación de la nube: comprueba que está encendida, que la petición sale de esta web y
 * quién la hace. `ownerId` es siempre el de la sesión: ninguna ruta acepta uno por parámetro.
 *
 * `part` es la parte de la configuración que hace falta.
 */
export async function withAccount(
  request: Request,
  operation: (ownerId: string) => Promise<Response>,
  /** Lo que tiene que estar encendido para que la operación exista. */
  feature: 'storage' | 'social' | 'accounts' | 'ai' = 'storage',
): Promise<Response> {
  if (!cloudConfig()[feature]) return new Response(null, { status: 404, headers });
  try {
    if (request.method !== 'GET' && !isSameOrigin(request)) throw new CloudError('forbidden', 403);
    const user = await currentUser();
    const expected = request.headers.get(ACCOUNT_HEADER);
    if (!user || (expected !== null && expected !== user.id)) {
      throw new CloudError('not_authenticated', 401);
    }
    return await operation(user.id);
  } catch (error) {
    if (error instanceof CloudError) return reply({ error: error.code }, error.status);
    if (error instanceof z.ZodError) return reply({ error: 'invalid_request' }, 422);
    console.error(error);
    return reply({ error: 'unavailable' }, 503);
  }
}

/** El navegador siempre dice de dónde viene una escritura, y una página ajena no lo puede falsear. */
function isSameOrigin(request: Request): boolean {
  const origin = URL.parse(request.headers.get('origin') ?? '');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  return origin !== null && origin.host === host;
}

export async function readJson<T>(
  request: Request,
  schema: z.ZodType<T>,
  maxBytes = 64 * 1024,
): Promise<T> {
  const body = await readLimited(request, maxBytes);
  if (!body) throw new CloudError('document_too_large', 413);
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(body));
  } catch {
    throw new CloudError('invalid_request', 400);
  }
  return schema.parse(value);
}

export const readId = (value: string) => {
  const id = z.uuid().safeParse(value);
  if (!id.success) throw new CloudError('invalid_request', 422);
  return id.data;
};

/** Resultado de una consulta hecha con la sesión del usuario: RLS decide qué filas ve. */
export function unwrap<T>({ data, error }: { data: T; error: unknown }): NonNullable<T> | null {
  if (error) {
    const known = toCloudError(error);
    // La función no existe: a esta base de datos le falta una migración.
    if ((error as { code?: unknown }).code === 'PGRST202')
      throw new CloudError('not_installed', 503);
    throw known ?? new Error(`La base de datos rechazó una consulta: ${JSON.stringify(error)}`);
  }
  return data ?? null;
}
