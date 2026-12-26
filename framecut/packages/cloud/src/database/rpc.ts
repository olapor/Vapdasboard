import type { DatabaseConfig } from '../config';

/** Llama a una función de Postgres con la identidad del servidor. */
export type CallFunction = (
  name: string,
  args: Readonly<Record<string, unknown>>,
) => Promise<unknown>;

/** Rechazo previsto por la base de datos. `code` es estable y se puede traducir en la interfaz. */
export class CloudError extends Error {
  constructor(
    readonly code: string,
    /** Estado HTTP con el que responder. */
    readonly status: number,
  ) {
    super(code);
    this.name = 'CloudError';
  }
}

/** Las funciones lanzan sus errores con SQLSTATE `PTxyz`, donde xyz es el estado HTTP. */
export function toCloudError(error: unknown): CloudError | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const { code, message } = error as { code?: unknown; message?: unknown };
  if (typeof code !== 'string' || typeof message !== 'string') return undefined;
  return /^PT\d{3}$/.test(code) ? new CloudError(message, Number(code.slice(2))) : undefined;
}

const TIMEOUT_MS = 15_000;

/** Cliente mínimo de la API de datos de Supabase (PostgREST). */
export function createSupabaseCaller(
  config: DatabaseConfig,
  fetcher: typeof fetch = fetch,
): CallFunction {
  return async (name, args) => {
    const response = await fetcher(new URL(`/rest/v1/rpc/${name}`, config.url), {
      method: 'POST',
      // Las claves `sb_secret_` no son JWT: van en `apikey` y no en `Authorization`.
      headers: { apikey: config.secretKey, 'content-type': 'application/json' },
      body: JSON.stringify(args),
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await response.text();
    if (response.ok) return text === '' ? null : (JSON.parse(text) as unknown);
    const failure = toCloudError(parseJson(text));
    // El cuerpo puede llevar datos del usuario: al registro solo va el estado.
    throw failure ?? new Error(`La base de datos rechazó «${name}» (${response.status})`);
  };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
