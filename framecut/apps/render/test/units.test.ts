import { mkdir, readdir, readFile, stat, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { FLICKS_PER_SECOND } from '@framecut/core';
import { describe, expect, test } from 'vitest';
import { readRenderConfig, readWorkerConfig } from '../src/config';
import { RenderFailure } from '../src/failure';
import { childEnvironment } from '../src/render/environment';
import { planRender } from '../src/render/plan';
import { isFastStart } from '../src/render/verify';
import { createLocalStorage } from '../src/storage/local-storage';
import { createWorkDirectory } from '../src/work-directory';
import {
  exportSettings,
  FIXTURES,
  mediaClip,
  project,
  richProject,
  title,
  track,
} from './documents';
import { config, temporaryFolder } from './render-helpers';

describe('plan', () => {
  const plan = (document: unknown, settings: unknown = exportSettings(), limits = {}) => {
    try {
      return planRender(document, settings, { ...config.limits, ...limits });
    } catch (error) {
      return error instanceof RenderFailure ? error.code : error;
    }
  };

  test('cuenta fotogramas y muestras, y reúne solo lo que se ve o se oye', async () => {
    const hidden = track('video', [mediaClip({ assetId: 'rgb', seconds: 1 })]);
    hidden.hidden = true;
    const heard = track('video', [mediaClip({ assetId: 'claqueta', seconds: 2 })]);
    heard.hidden = true;
    const silenced = track('audio', [mediaClip({ assetId: 'h264-aac', seconds: 1 })]);
    silenced.muted = true;
    const document = await project([hidden, heard, silenced, track('text', [title('x', 0, 1)])]);
    const result = plan(document, exportSettings({ frameRate: { num: 30000, den: 1001 } }));
    // El último fotograma cubre el final: el sonido dura lo mismo que la imagen.
    expect(result).toMatchObject({ frames: 60, samples: 96096 });
    expect((result as { assets: { id: string }[] }).assets.map(({ id }) => id)).toEqual([
      'claqueta',
    ]);
  });

  test('rechaza lo que no entiende o no cabe en el servidor', async () => {
    const document = await richProject();
    expect(plan('no es un proyecto')).toBe('invalid-document');
    expect(plan({ ...document, schemaVersion: 999 })).toBe('newer-document');
    expect(plan({ ...document, assets: {} })).toBe('invalid-document');
    expect(plan(document, { ...exportSettings(), width: 641 })).toBe('invalid-settings');
    expect(plan(document, { ...exportSettings(), extra: '-y' })).toBe('invalid-settings');
    expect(plan(await project([]))).toBe('empty-project');
    for (const limits of [
      { maxDurationSeconds: 3 },
      { maxPixels: 640 * 360 - 1 },
      { maxClips: 3 },
      { maxOutputBytes: 1_000_000 },
    ]) {
      expect(plan(document, exportSettings(), limits), JSON.stringify(limits)).toBe(
        'limit-exceeded',
      );
    }
  });

  test('un clip colocado a años de distancia no llega a empezar', async () => {
    const document = await project([track('text', [title('x', 0, 1)])]);
    const [clip] = document.tracks[0]?.clips ?? [];
    if (clip) clip.start = 10_000_000 * FLICKS_PER_SECOND;
    expect(plan(document)).toBe('limit-exceeded');
  });
});

test('los procesos hijos no reciben las claves del worker', () => {
  const seen = childEnvironment({
    PATH: '/bin',
    TMPDIR: '/tmp/x',
    DATABASE_URL: 'postgres://clave',
    AWS_SECRET_ACCESS_KEY: 'clave',
    HTTPS_PROXY: 'http://proxy',
    NODE_OPTIONS: '--inspect',
  });
  expect(seen).toEqual({ PATH: '/bin', TMPDIR: '/tmp/x' });
});

describe('configuración', () => {
  test('por defecto, Chromium va aislado', () => {
    expect(readRenderConfig({}).tools.sandbox).toBe(true);
  });

  test('la reserva tiene que aguantar varios latidos perdidos', () => {
    const env = { DATABASE_URL: 'postgres://x', RENDER_STORAGE_DIR: '/x' };
    expect(readWorkerConfig(env).worker.concurrency).toBe(1);
    expect(() => readWorkerConfig({ ...env, RENDER_LEASE_SECONDS: '6' })).toThrow(/triple/);
    expect(() => readWorkerConfig({ ...env, RENDER_X264_PRESET: '-y' })).toThrow(/PRESET/);
  });
});

describe('almacén local', () => {
  const signal = new AbortController().signal;

  test('publica entero o nada, y borrar lo que no está no falla', async () => {
    const root = await temporaryFolder();
    const storage = createLocalStorage(root);
    await writeFile(join(root, 'nuevo'), 'contenido');
    await storage.publish(join(root, 'nuevo'), 'a/b/c.mp4', signal);
    expect(await readFile(join(root, 'salidas/a/b/c.mp4'), 'utf8')).toBe('contenido');
    expect(await readdir(join(root, 'salidas/a/b'))).toEqual(['c.mp4']);
    await storage.remove('a/b/c.mp4');
    await storage.remove('a/b/c.mp4');
    await expect(storage.publish(join(root, 'no-existe'), 'a/x', signal)).rejects.toThrow();
    expect(await readdir(join(root, 'salidas/a'))).toEqual(['b']);
  });

  test('ninguna clave sale de su carpeta, y no se siguen enlaces', async () => {
    const root = await temporaryFolder();
    const storage = createLocalStorage(root);
    await mkdir(join(root, 'originales/ana'), { recursive: true });
    await mkdir(join(root, 'originales/luis'));
    await writeFile(join(root, 'originales/luis/foto'), 'de Luis');
    await symlink(join(root, 'originales/luis/foto'), join(root, 'originales/ana/enlace'));
    const mine = storage.sources('ana');
    await expect(mine.fetch('../luis/foto', '', signal)).rejects.toThrow(/fuera/);
    expect(await mine.fetch('enlace', '', signal)).toBeUndefined();
    expect(await mine.fetch('foto', '', signal)).toBeUndefined();
    expect(() => storage.sources('../..')).toThrow(/fuera/);
    await expect(storage.publish('/x', '../fuera', signal)).rejects.toThrow(/fuera/);
  });
});

test('la carpeta temporal recoge las de procesos muertos y respeta las demás', async () => {
  const root = await temporaryFolder();
  const id = '00000000-0000-4000-8000-000000000000';
  const alive = `${process.ppid}-${id}`;
  // Linux no da números de proceso tan altos.
  for (const name of [`99999999-${id}`, alive, 'ajena']) await mkdir(join(root, name));
  const directory = await createWorkDirectory(root);
  expect((await readdir(root)).sort()).toEqual(
    [alive, 'ajena', directory.slice(root.length + 1)].sort(),
  );
  expect((await stat(directory)).mode & 0o777).toBe(0o700);
});

test('distingue un MP4 con el índice al principio', async () => {
  expect(await isFastStart(join(FIXTURES, 'rgb.mp4'))).toBe(false);
  expect(await isFastStart(join(FIXTURES, 'falso.mp4'))).toBe(false);
});
