import { describe, expect, it, vi } from 'vitest';
import { CloudRequestError, createCloudRepository } from './cloud-client';

const json = (body: unknown, status = 200) => Response.json(body, { status });
const signal = new AbortController().signal;

/** Servidor y almacén en un solo `fetch`. `failures` son los envíos de partes que se pierden. */
function createServer(parts: number, failures = 0) {
  const stored = new Map<string, number>();
  let left = failures;
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const url = input as string;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : init?.body;
    if (url === '/api/nube/subidas') return json({ status: 'uploading', partBytes: 4, parts });
    if (url.endsWith('/partes')) {
      const [partNumber] = (body as { parts: number[] }).parts;
      return json({ parts: [{ url: `https://r2.example/${partNumber}` }] });
    }
    if (url.startsWith('https://r2.example/')) {
      if (left > 0) {
        left -= 1;
        throw new TypeError('Failed to fetch');
      }
      stored.set(url.slice(-1), (body as Blob).size);
      return new Response(null, { headers: { etag: `"${url.slice(-1)}"` } });
    }
    return json({ status: 'processing', received: body });
  });
  return { fetcher, stored };
}

const upload = (fetcher: typeof fetch, onProgress = vi.fn()) =>
  createCloudRepository('ana', fetcher).upload({
    ...{ projectId: 'p', assetId: 'a', name: 'v.mp4', file: new Blob(['0123456789']) },
    ...{ onProgress, signal },
  });

describe('cliente de la nube', () => {
  it('parte el archivo, repite lo que falla y cierra la subida con todas las partes', async () => {
    vi.useFakeTimers();
    const { fetcher, stored } = createServer(3, 2);
    const onProgress = vi.fn();
    const done = upload(fetcher, onProgress);
    await vi.runAllTimersAsync();
    await done;
    vi.useRealTimers();
    expect(Object.fromEntries(stored)).toEqual({ '1': 4, '2': 4, '3': 2 });
    expect(onProgress).toHaveBeenLastCalledWith(10);
    const last = fetcher.mock.lastCall;
    expect(last?.[0]).toBe('/api/nube/subidas/a/completar');
    expect(JSON.parse(last?.[1]?.body as string).parts).toHaveLength(3);
  });

  it('se rinde si no hay manera, sin cerrar la subida', async () => {
    vi.useFakeTimers();
    const { fetcher } = createServer(1, 99);
    const failed = expect(upload(fetcher)).rejects.toThrow('offline');
    await vi.runAllTimersAsync();
    await failed;
    vi.useRealTimers();
    expect(fetcher.mock.calls.some(([url]) => (url as string).endsWith('completar'))).toBe(false);
  });

  it('dice en qué cuenta cree estar y traduce los errores', async () => {
    const fetcher = vi.fn<typeof fetch>(() =>
      Promise.resolve(json({ error: 'not_authenticated' }, 401)),
    );
    await expect(createCloudRepository('ana', fetcher).list()).rejects.toEqual(
      new CloudRequestError('not_authenticated'),
    );
    expect(fetcher.mock.calls[0]?.[1]?.headers).toMatchObject({ 'x-framecut-cuenta': 'ana' });
  });
});
