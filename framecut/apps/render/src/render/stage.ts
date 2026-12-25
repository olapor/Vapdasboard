import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join } from 'node:path';
import type { Writable } from 'node:stream';
import { frameBytes, SAMPLE_BYTES } from '../protocol';
import type { TrackName } from '../protocol';
import type { RenderPlan } from './plan';

/** Archivos de la página que compone, por su ruta. */
export type PageFiles = ReadonlyMap<string, { type: string; body: Buffer }>;

export interface StageOptions {
  page: PageFiles;
  plan: RenderPlan;
  video: Writable;
  audio: Writable | undefined;
  onFrame: (sent: number) => void;
  /** Chromium ha intentado salir de este servidor. */
  onBlocked: () => void;
}

export interface Stage {
  /** Dirección y puerto, sin protocolo. */
  host: string;
  url: string;
  close: () => Promise<void>;
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
};

const HEADERS = {
  'content-security-policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; " +
    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'cross-origin-resource-policy': 'same-origin',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'cache-control': 'no-store',
};

export async function readPage(directory: string): Promise<PageFiles> {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  const files = entries.filter((entry) => entry.isFile());
  return new Map(
    await Promise.all(
      files.map(async ({ parentPath, name }) => {
        const path = join(parentPath, name);
        const type = TYPES[extname(name)] ?? 'application/octet-stream';
        const key = path.slice(directory.length + 1);
        return [key, { type, body: await readFile(path) }] as const;
      }),
    ),
  );
}

/**
 * Servidor local de un solo trabajo. Entrega la página y recibe de ella la película, que pasa a
 * FFmpeg sin guardarla. Hace también de proxy de Chromium: así, todo lo que intente pedir a otra
 * dirección llega aquí y se rechaza.
 */
export async function openStage(options: StageOptions): Promise<Stage> {
  const prefix = `/${randomBytes(24).toString('hex')}/`;
  const { plan, page, onFrame, onBlocked } = options;
  const receivers: Record<TrackName, Receive> = {
    video: receiver(options.video, plan.frames, () => frameBytes(plan.settings), onFrame),
    audio: receiver(options.audio, plan.samples * SAMPLE_BYTES),
  };
  let host = '';

  const handle = async (request: IncomingMessage, response: ServerResponse) => {
    const url = request.url ?? '';
    // Una dirección completa es una petición para el proxy, no para este servidor.
    if (!url.startsWith('/')) {
      onBlocked();
      return void response.writeHead(403).end();
    }
    if (request.headers.host !== host || !url.startsWith(prefix)) {
      return void response.writeHead(404).end();
    }
    const path = url.slice(prefix.length);
    if (request.method === 'POST') {
      const [track, index] = path.split('/');
      const receive = track === 'video' || track === 'audio' ? receivers[track] : undefined;
      const accepted = await receive?.(request, Number(index));
      return void response.writeHead(accepted ? 204 : 400).end();
    }
    const file = request.method === 'GET' ? page.get(path) : undefined;
    if (!file) return void response.writeHead(404).end();
    response.writeHead(200, { ...HEADERS, 'content-type': file.type }).end(file.body);
  };

  const server = createServer((request, response) => {
    handle(request, response).catch((error: unknown) => {
      // Con la tubería rota no se responde: la causa la da el final de FFmpeg, que llega enseguida.
      if (!(error instanceof PipeClosed)) response.destroy();
    });
  });
  server.on('connect', (_request, socket) => {
    onBlocked();
    socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('Sin puerto local');
  host = `127.0.0.1:${address.port}`;
  return {
    host,
    url: `http://${host}${prefix}index.html`,
    async close() {
      server.closeAllConnections();
      server.close();
      await once(server, 'close');
    },
  };
}

type Receive = (request: IncomingMessage, index: number) => Promise<boolean>;

/**
 * Acepta los bloques de una pista en orden y sin pasarse del total. No responde hasta que la tubería
 * los ha admitido: es lo que frena a la página.
 */
function receiver(
  pipe: Writable | undefined,
  total: number,
  blockBytes?: () => number,
  onBlock?: (received: number) => void,
): Receive {
  let next = 0;
  let received = 0;
  return async (request, index) => {
    const bytes = Number(request.headers['content-length']);
    if (!pipe || index !== next || !(bytes > 0)) return false;
    if (blockBytes && bytes !== blockBytes()) return false;
    const units = blockBytes ? 1 : bytes;
    if (received + units > total) return false;
    next++;
    for await (const chunk of request) {
      if (!pipe.write(chunk)) await drained(pipe);
    }
    received += units;
    onBlock?.(received);
    if (received === total) pipe.end();
    return true;
  };
}

class PipeClosed extends Error {}

async function drained(pipe: Writable): Promise<void> {
  // Una tubería rota nunca se vacía.
  if (pipe.destroyed) throw new PipeClosed();
  const settled = new AbortController();
  const { signal } = settled;
  try {
    await Promise.race([
      once(pipe, 'drain', { signal }),
      once(pipe, 'close', { signal }).then(() => {
        throw new PipeClosed();
      }),
    ]);
  } catch (error) {
    throw pipe.destroyed ? new PipeClosed() : error;
  } finally {
    settled.abort();
  }
}
