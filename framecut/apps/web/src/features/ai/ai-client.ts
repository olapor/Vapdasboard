import {
  linesResultSchema,
  momentsResultSchema,
  publishResultSchema,
} from '@framecut/cloud/ai-contract';
import type { AiKind, AiRequest, AiResults } from '@framecut/cloud/ai-contract';
import { z } from 'zod';

/** `code` es el que da el servidor, o `offline` si no se ha podido llegar a él. */
export class AiRequestError extends Error {
  constructor(readonly code: string) {
    super(`La IA respondió: ${code}`);
    this.name = 'AiRequestError';
  }
}

const usageSchema = z.object({ used: z.int(), limit: z.int() });
export type AiUsage = z.infer<typeof usageSchema>;

const statusSchema = usageSchema.extend({
  plans: z
    .array(z.object({ id: z.enum(['free', 'creator', 'pro', 'studio']), limit: z.int() }))
    .nullable(),
});
export type AiStatus = z.infer<typeof statusSchema>;

const RESULTS: { [K in AiKind]: z.ZodType<AiResults[K]> } = {
  publish: publishResultSchema,
  fix: linesResultSchema,
  translate: linesResultSchema,
  moments: momentsResultSchema,
};

export type AiAnswer<K extends AiKind> = AiUsage & { result: AiResults[K] };

export interface AiClient {
  status(): Promise<AiStatus>;
  ask<K extends AiKind>(
    request: Extract<AiRequest, { kind: K }>,
    signal: AbortSignal,
  ): Promise<AiAnswer<K>>;
}

/** Habla con el servidor propio. La clave de la API nunca llega aquí. */
export function createAiClient(fetcher: typeof fetch = (...args) => fetch(...args)): AiClient {
  const send = async (init: RequestInit): Promise<unknown> => {
    let response: Response;
    try {
      response = await fetcher('/api/ia', { cache: 'no-store', ...init });
    } catch (error) {
      init.signal?.throwIfAborted();
      throw error instanceof TypeError ? new AiRequestError('offline') : error;
    }
    const reply: unknown = await response.json().catch(() => undefined);
    if (response.ok) return reply;
    const code = (reply as { error?: unknown } | undefined)?.error;
    throw new AiRequestError(typeof code === 'string' ? code : 'unavailable');
  };
  return {
    status: async () => statusSchema.parse(await send({ method: 'GET' })),
    async ask<K extends AiKind>(
      request: Extract<AiRequest, { kind: K }>,
      signal: AbortSignal,
    ): Promise<AiAnswer<K>> {
      const reply = await send({
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request),
        signal,
      });
      const { used, limit } = usageSchema.parse(reply);
      const result = RESULTS[request.kind as K].parse((reply as { result?: unknown }).result);
      return { used, limit, result };
    },
  };
}
