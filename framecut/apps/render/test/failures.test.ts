import { mkdir, readFile, stat, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { asFailure } from '../src/failure';
import { launchBrowser } from '../src/render/browser';
import type { PageFiles } from '../src/render/stage';
import { folderSource } from '../src/storage/local-storage';
import {
  benchmarkProject,
  copySources,
  exportSettings,
  FIXTURES,
  mediaClip,
  project,
  title,
  track,
} from './documents';
import type { SourceName } from './documents';
import {
  config,
  DIST,
  descendants,
  render,
  run,
  survivors,
  temporaryFolder,
  until,
} from './render-helpers';
import type { ProcessInfo } from './render-helpers';

const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'sin fallo',
    (error: unknown) => {
      const { code, transient } = asFailure(error);
      return transient ? `${code} (pasajero)` : code;
    },
  );

const small = exportSettings({ width: 320, height: 180 });
const withVideo = (assetId: SourceName) =>
  project([track('video', [mediaClip({ assetId, seconds: 2 })])]);

describe('medios que no sirven', () => {
  test('un archivo que no es un vídeo o está cortado se rechaza a la primera', async () => {
    for (const name of ['falso', 'cortado'] as const) {
      const attempt = render(await withVideo(name), small, { sources: [name] });
      expect(await codeOf(attempt), name).toBe('media-unreadable');
    }
  });

  test('si falta, o su tamaño no es el que se importó, no se llega a abrir nada', async () => {
    const document = await withVideo('rgb');
    expect(await codeOf(render(document, small))).toBe('media-missing');
    const folder = await temporaryFolder();
    await writeFile(
      join(folder, 'rgb'),
      (await readFile(join(FIXTURES, 'rgb.mp4'))).subarray(0, 900),
    );
    expect(await codeOf(render(document, small, { folder }))).toBe('media-unreadable');
  });

  test('un vídeo con buen índice y el interior destrozado no se exporta a medias', async () => {
    const folder = await temporaryFolder();
    const path = join(folder, 'h264-aac');
    await run('ffmpeg', [
      ...['-v', 'error', '-i', join(FIXTURES, 'h264-aac.mp4'), '-c', 'copy'],
      ...['-movflags', '+faststart', '-f', 'mp4', path],
    ]);
    const bytes = await readFile(path);
    for (let i = Math.floor(bytes.length / 3); i < bytes.length; i += 3) {
      bytes[i] = (i * 31) & 255;
    }
    await writeFile(path, bytes);
    const document = await withVideo('h264-aac');
    const asset = document.assets['h264-aac'];
    if (asset) asset.bytes = bytes.length;
    expect(await codeOf(render(document, small, { folder }))).toBe('media-unreadable');
  });

  test('un enlace no saca archivos de la carpeta de medios', async () => {
    const folder = await temporaryFolder();
    await symlink(join(FIXTURES, 'rgb.mp4'), join(folder, 'rgb'));
    expect(await codeOf(render(await withVideo('rgb'), small, { folder }))).toBe('media-missing');
  });

  test.each(['../secreto', '..', '/etc/passwd', 'a/b', 'a\\b', '.oculto', 'a\0b', ''])(
    'una clave de recurso como %j no llega al disco',
    async (id) => {
      const document = await withVideo('rgb');
      const [asset] = Object.values(document.assets);
      const [clip] = document.tracks[0]?.clips ?? [];
      if (!asset || clip?.kind !== 'media') throw new Error('Documento de prueba sin clip');
      clip.assetId = id;
      const attack = { ...document, assets: { [id]: { ...asset, id } } };
      expect(await codeOf(render(attack, small))).toBe('invalid-document');
      // Y si llegara, el almacén tampoco la aceptaría.
      if (id.includes('..') || id.startsWith('/')) {
        const source = folderSource(await temporaryFolder());
        await expect(source.fetch(id, '', new AbortController().signal)).rejects.toThrow(/fuera/);
      }
    },
  );
});

describe('límites y cancelación', () => {
  /** Interrumpe un render largo cuando ya está en marcha y comprueba que no deja nada. */
  const interrupted = async (
    options: Pick<Parameters<typeof render>[2] & object, 'limits' | 'signal'>,
    onStarted: () => void = () => undefined,
  ) => {
    const before = new Set((await descendants(process.pid)).map(({ pid }) => pid));
    // Se anotan todo el rato: con la máquina cargada, un límite puede saltar antes del primer
    // fotograma.
    const seen = new Map<string, ProcessInfo>();
    const timer = setInterval(() => {
      void descendants(process.pid).then((all) => {
        for (const info of all) {
          if (!before.has(info.pid)) seen.set(`${info.pid}@${info.started}`, info);
        }
      });
    }, 30);
    let started = false;
    const code = await codeOf(
      render(await benchmarkProject(), exportSettings({ width: 1920, height: 1080 }), {
        sources: ['hd30'],
        ...options,
        onProgress: () => {
          if (!started) onStarted();
          started = true;
        },
      }),
    ).finally(() => clearInterval(timer));
    const running = [...seen.values()];
    const names = running.map(({ name }) => name);
    expect(names).toContain('ffmpeg');
    expect(names.filter((name) => name.startsWith('chrome')).length).toBeGreaterThan(2);
    await until(async () => (await survivors(running)).length === 0, 5);
    return code;
  };

  test('cancelar detiene Chromium y FFmpeg enseguida', async () => {
    const controller = new AbortController();
    let canceled = 0;
    const code = await interrupted({ signal: controller.signal }, () => {
      canceled = performance.now();
      controller.abort(new Error('cancelado'));
    });
    expect(code).toBe('internal (pasajero)'); // Lo que se le dio como motivo, sin interpretar.
    expect(performance.now() - canceled).toBeLessThan(6000);
  });

  test('pasarse de tiempo o de memoria lo detiene, y no se reintenta', async () => {
    expect(await interrupted({ limits: { jobTimeoutSeconds: 4 } })).toBe('time-exceeded');
    expect(await interrupted({ limits: { maxMemoryBytes: 150 * 1024 ** 2 } })).toBe(
      'memory-exceeded',
    );
  });

  test('si cancelan antes de empezar, no se lanza nada', async () => {
    const signal = AbortSignal.abort(new Error('ya'));
    const before = await descendants(process.pid);
    await expect(
      render(await withVideo('rgb'), small, { sources: ['rgb'], signal }),
    ).rejects.toThrow('ya');
    expect((await descendants(process.pid)).length).toBeLessThanOrEqual(before.length);
  });
});

describe('procesos que fallan', () => {
  test.each([
    ['pipe:3', 'encoder-failed (pasajero)'],
    ['--type=renderer', 'browser-failed (pasajero)'],
  ])(
    'si muere a mitad el proceso con %s, se sabe quién ha sido y no queda nada',
    async (victim, expected) => {
      const document = await benchmarkProject();
      let started: Awaited<ReturnType<typeof descendants>> = [];
      let killed = false;
      const attempt = render(document, exportSettings({ width: 1280, height: 720 }), {
        sources: ['hd30'],
        onProgress: () => {
          if (killed) return;
          killed = true;
          void descendants(process.pid).then(async (all) => {
            started = all;
            for (const { pid } of all) {
              const command = await readFile(`/proc/${pid}/cmdline`, 'latin1').catch(() => '');
              if (command.includes(victim)) process.kill(pid, 'SIGKILL');
            }
          });
        },
      });
      expect(await codeOf(attempt)).toBe(expected);
      const own = started.filter(({ name }) => /^(ffmpeg|chrome)/.test(name));
      expect(own.length).toBeGreaterThan(3);
      await until(async () => (await survivors(own)).length === 0, 5);
    },
  );

  test('si la página se queda parada, se corta', async () => {
    const script = 'globalThis.renderJob = () => new Promise(() => undefined);';
    const page: PageFiles = new Map([
      ['index.html', { type: 'text/html', body: Buffer.from('<script src="x.js"></script>') }],
      ['x.js', { type: 'text/javascript', body: Buffer.from(script) }],
    ]);
    const limits = { stallTimeoutSeconds: 2 };
    const document = await project([track('text', [title('x', 0, 1)])]);
    expect(await codeOf(render(document, small, { page, limits }))).toBe('stalled (pasajero)');
  });
});

/** Página que sustituye a la de verdad: hace lo que haría alguien que hubiera tomado el control. */
const hostilePage = (target: string): PageFiles => {
  const script = `
    globalThis.renderJob = async () => {
      const quiet = (action) => Promise.resolve().then(action).catch(() => undefined);
      for (const url of ['${target}', 'http://example.com/', 'https://example.com/']) {
        await quiet(() => fetch(url, { mode: 'no-cors' }));
        await quiet(() => navigator.sendBeacon(url, 'x'));
        await quiet(() => new Promise((done) => {
          const image = new Image();
          image.onload = image.onerror = done;
          image.src = url;
        }));
        await quiet(() => new Promise((done) => {
          const socket = new WebSocket(url.replace('http', 'ws'));
          socket.onopen = socket.onerror = done;
        }));
        await quiet(() => new Promise((done) => {
          const frame = document.createElement('iframe');
          frame.onload = done;
          frame.src = url;
          document.body.append(frame);
          setTimeout(done, 500);
        }));
      }
      return { ok: false, reason: 'graphics' };
    };`;
  return new Map([
    ['index.html', { type: 'text/html', body: Buffer.from('<script src="x.js"></script>') }],
    ['x.js', { type: 'text/javascript', body: Buffer.from(script) }],
  ]);
};

describe('Chromium no sale de su servidor', () => {
  /** Un servicio interno cualquiera de la misma máquina. */
  async function victim() {
    const hits: string[] = [];
    const server = createServer((request, response) => {
      hits.push(request.url ?? '');
      response.end('secreto');
    });
    server.on('upgrade', (request, socket) => {
      hits.push(`ws ${request.url}`);
      socket.destroy();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    return { url: `http://127.0.0.1:${port}/`, hits, close: () => void server.close() };
  }

  test('ni a internet ni a otros puertos de la máquina', async () => {
    const internal = await victim();
    const document = await project([track('text', [title('x', 0, 0.2)])]);
    const attempt = render(document, small, { page: hostilePage(internal.url) });
    // Es la respuesta de la página: ha llegado al final de su lista.
    await expect(attempt).rejects.toThrow('sin WebGL2');
    expect(internal.hits).toEqual([]);
    internal.close();
  });

  test('tampoco sin la política de contenido: lo impide el propio proceso de red', async () => {
    const internal = await victim();
    const page = hostilePage(internal.url);
    const proxied: string[] = [];
    // Un servidor como el de verdad, pero sin cabeceras de seguridad.
    const server = createServer((request, response) => {
      const url = request.url ?? '';
      if (!url.startsWith('/')) {
        proxied.push(url);
        return void response.writeHead(403).end();
      }
      const file = page.get(url.slice(1));
      response.writeHead(file ? 200 : 404, { 'content-type': file?.type }).end(file?.body);
    });
    server.on('connect', (request, socket) => {
      proxied.push(request.url ?? '');
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
    const browser = await launchBrowser(host, config.tools, () => undefined);
    try {
      const document = await project([]);
      const job = { document, settings: small, frames: 0, samples: 0, assetIds: [] };
      await browser.run(`http://${host}/index.html`, job, []);
    } finally {
      await browser.kill();
      server.closeAllConnections();
      server.close();
    }
    expect(internal.hits).toEqual([]);
    expect(proxied).toContain(internal.url);
    expect(proxied).toContain('http://example.com/');
    expect(proxied).toContain('example.com:443');
    internal.close();
  });
});

describe('herramienta local', () => {
  const cli = (...args: string[]) =>
    run(process.execPath, [join(DIST, 'cli.js'), ...args], {
      env: { ...process.env, RENDER_CHROMIUM_SANDBOX: `${config.tools.sandbox}` },
    });

  test('exporta sin base de datos y no deja temporales', async () => {
    const folder = await temporaryFolder();
    await copySources(join(folder, 'medios'), 'rgb');
    await writeFile(join(folder, 'proyecto.json'), JSON.stringify(await withVideo('rgb')));
    const { stdout } = await run(
      process.execPath,
      [join(DIST, 'cli.js'), 'proyecto.json', 'medios', 'fuera/salida.mp4'],
      {
        env: {
          ...process.env,
          INIT_CWD: folder,
          RENDER_WORK_DIR: join(folder, 'temporal'),
          RENDER_CHROMIUM_SANDBOX: `${config.tools.sandbox}`,
        },
      },
    );
    expect(JSON.parse(stdout)).toMatchObject({ frames: 50, seconds: 2 });
    expect((await stat(join(folder, 'fuera/salida.mp4'))).size).toBeGreaterThan(1000);
    expect((await run('ls', ['-A', join(folder, 'temporal')])).stdout).toBe('');
  });

  test('si falla, dice por qué y no crea el archivo', async () => {
    const folder = await temporaryFolder();
    await mkdir(join(folder, 'medios'));
    await writeFile(join(folder, 'proyecto.json'), '{"schemaVersion":2}');
    const output = join(folder, 'salida.mp4');
    const failure = cli(join(folder, 'proyecto.json'), join(folder, 'medios'), output);
    await expect(failure).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining('"code":"invalid-'),
    });
    await expect(stat(output)).rejects.toThrow();
    await expect(cli()).rejects.toMatchObject({ code: 2 });
  });
});
