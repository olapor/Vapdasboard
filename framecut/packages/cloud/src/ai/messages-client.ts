import { z } from 'zod';
import type { AiConfig } from '../config';

/** Fijada: otra versión puede cambiar la forma de las peticiones y de las respuestas. */
const API_VERSION = '2026-10-21';
/** Da tiempo a la respuesta más larga normal. La base de datos olvida la reserva en marcha a los tres minutos. */
const TIMEOUT_MS = 150_000;

const messageSchema = z.object({
  stop_reason: z.string().nullable(),
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
});

export type AiFailure =
  'ai_unavailable' | 'ai_overloaded' | 'ai_timeout' | 'ai_refused' | 'ai_bad_result';

/** El mensaje acaba en los registros: nunca lleva lo que se envió ni lo que se recibió. */
export class AiError extends Error {
  constructor(
    readonly code: AiFailure,
    /** La API pudo cobrar esta llamada. Las que rechaza con un error no las cobra. */
    readonly billed: boolean,
    detail: string,
  ) {
    super(`La API de Claude no dio resultado: ${detail}`);
    this.name = 'AiError';
  }
}

export interface Question {
  /** Instrucciones. Lo que escriba el usuario no va aquí. */
  system: string;
  /** Datos de trabajo, que se envían como JSON. */
  data: unknown;
  /** Forma de la respuesta, en JSON Schema. */
  schema: Readonly<Record<string, unknown>>;
  /** Incluye lo que el modelo piense antes de contestar. */
  maxTokens: number;
}

export type Ask = (question: Question) => Promise<unknown>;

/**
 * La única operación que se usa de la API de Claude. Va sin su biblioteca porque en Cloudflare todo el
 * servidor tiene que caber en 3 MB. No reintenta: cada intento puede cobrarse, y lo decide la persona.
 */
export function createAsk(
  config: AiConfig,
  fetcher: typeof fetch,
  timeoutMs: number = TIMEOUT_MS,
): Ask {
  return async ({ system, data, schema, maxTokens }) => {
    let status: number;
    let body: string;
    try {
      const response = await fetcher(new URL('/v1/messages', config.apiUrl), {
        method: 'POST',
        headers: {
          'x-api-key': config.apiKey,
          'anthropic-version': API_VERSION,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: config.model,
          max_tokens: maxTokens,
          system,
          messages: [{ role: 'user', content: JSON.stringify(data) }],
          output_config: { format: { type: 'json_schema', schema } },
        }),
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
      });
      status = response.status;
      body = await response.text();
    } catch (error) {
      // No se sabe si llegó a contestar: se da por cobrada.
      const name = error instanceof Error ? error.name : 'desconocido';
      throw new AiError(name === 'TimeoutError' ? 'ai_timeout' : 'ai_unavailable', true, name);
    }
    if (status !== 200) {
      const failure = z
        .object({ error: z.object({ type: z.string().regex(/^\w{1,40}$/) }) })
        .safeParse(parseJson(body));
      const detail = `${status}${failure.success ? `, ${failure.data.error.type}` : ''}`;
      const overloaded = status === 429 || status === 529;
      throw new AiError(overloaded ? 'ai_overloaded' : 'ai_unavailable', false, detail);
    }
    const message = messageSchema.safeParse(parseJson(body));
    if (!message.success) throw new AiError('ai_bad_result', true, 'respuesta desconocida');
    const { stop_reason: reason, content } = message.data;
    if (reason === 'refusal') throw new AiError('ai_refused', true, reason);
    if (reason !== 'end_turn') throw new AiError('ai_bad_result', true, String(reason));
    const answer = parseJson(content.findLast(({ type }) => type === 'text')?.text ?? '');
    if (answer === undefined) throw new AiError('ai_bad_result', true, 'no es JSON');
    return answer;
  };
}

/** El error de `JSON.parse` cita un trozo del texto, y aquí el texto es de una persona. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
