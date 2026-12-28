import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface ClaudeCall {
  model: string;
  system: string;
  data: Record<string, unknown>;
  maxTokens: number;
}

export interface ClaudeReply {
  status?: number;
  /** Lo que contesta el modelo. Una cadena va tal cual; lo demás, como JSON. */
  answer?: unknown;
  stopReason?: string;
  /** Tipo de error de la API, con `status`. */
  error?: string;
  delayMs?: number;
}

/**
 * Sustituto de la API de Claude para las pruebas. No es un modelo: contesta algo fijo con la forma que se le
 * pide, exige la clave y rechaza lo que la API de verdad rechazaría de estas peticiones.
 */
export async function startClaudeDouble({ apiKey, model }: { apiKey: string; model: string }) {
  const calls: ClaudeCall[] = [];
  const queue: ClaudeReply[] = [];
  const server = createServer((request, response) => {
    void (async () => {
      let raw = '';
      for await (const chunk of request) raw += String(chunk);
      const send = (status: number, value: unknown) =>
        response
          .writeHead(status, { 'content-type': 'application/json' })
          .end(JSON.stringify(value));
      const fail = (status: number, type: string) =>
        send(status, { type: 'error', error: { type, message: `Eco de lo enviado: ${raw}` } });

      if (request.method !== 'POST' || request.url !== '/v1/messages') {
        return fail(404, 'not_found_error');
      }
      if (request.headers['x-api-key'] !== apiKey) return fail(401, 'authentication_error');
      const body = JSON.parse(raw) as Record<string, unknown>;
      const allowed = ['model', 'max_tokens', 'system', 'messages', 'output_config'];
      const valid =
        request.headers['anthropic-version'] === '2026-10-21' &&
        Object.keys(body).every((name) => allowed.includes(name));
      if (!valid) return fail(400, 'invalid_request_error');
      if (body['model'] !== model) return fail(404, 'not_found_error');
      const [message] = body['messages'] as { role: string; content: string }[];
      const data = JSON.parse(message?.content ?? '') as Record<string, unknown>;
      const system = String(body['system']);
      calls.push({ model, system, data, maxTokens: Number(body['max_tokens']) });

      const reply = queue.shift() ?? {};
      if (reply.delayMs) await new Promise((done) => setTimeout(done, reply.delayMs));
      if (reply.error) return fail(reply.status ?? 500, reply.error);
      const answer = reply.answer ?? usualAnswer(system, data);
      return send(200, {
        id: 'msg_pruebas',
        type: 'message',
        role: 'assistant',
        model,
        content: [
          { type: 'thinking', thinking: '', signature: 'x' },
          { type: 'text', text: typeof answer === 'string' ? answer : JSON.stringify(answer) },
        ],
        stop_reason: reply.stopReason ?? 'end_turn',
        usage: { input_tokens: 1, output_tokens: 1 },
      });
    })().catch(() => response.writeHead(500).end());
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    calls,
    /** Lo que contestará a las próximas peticiones, en orden. */
    reply: (...replies: ClaudeReply[]) => void queue.push(...replies),
    close: () => void server.close(),
  };
}

function usualAnswer(system: string, data: Record<string, unknown>): unknown {
  if ('transcript' in data) {
    return {
      titles: ['Un título de prueba', 'Otro título de prueba'],
      description: 'Una descripción de prueba.',
      tags: ['#edición', 'vídeo corto'],
    };
  }
  if ('segments' in data) {
    const { length } = data['segments'] as unknown[];
    return {
      moments: [{ first: 0, last: length - 1, title: 'El mejor momento', reason: 'Engancha.' }],
    };
  }
  const captions = data['captions'] as { id: number; text: string }[];
  const translating = system.includes('translate');
  return {
    lines: captions.map(({ id, text }) => ({
      id,
      text: translating
        ? `[tr] ${text}`
        : `${text.charAt(0).toUpperCase()}${text.slice(1).replace(/\.?$/, '.')}`,
    })),
  };
}
