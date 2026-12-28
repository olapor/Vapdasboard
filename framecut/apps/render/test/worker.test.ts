import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ExportSettings, ProjectDocument } from '@framecut/core';
import { afterAll, beforeAll, describe, expect, onTestFinished, test } from 'vitest';
import { createRenderQueue } from '../src/queue/render-queue';
import type { RenderQueue } from '../src/queue/render-queue';
import {
  benchmarkProject,
  copySources,
  exportSettings,
  mediaClip,
  project,
  title,
  track,
} from './documents';
import type { SourceName } from './documents';
import { createDatabase, hasPostgres } from './postgres';
import type { TestDatabase } from './postgres';
import {
  descendants,
  DIST,
  probe,
  SANDBOX,
  survivors,
  temporaryFolder,
  until,
} from './render-helpers';

interface LogLine {
  event: string;
  job?: string;
  attempt?: number;
  code?: string;
  [field: string]: unknown;
}

/** El worker compilado, en su propio proceso. */
interface Worker {
  process: ChildProcess;
  pid: number;
  log: LogLine[];
  output: () => string;
  exited: Promise<number | null>;
}

const small = exportSettings({ width: 320, height: 180 });
const FULL_HD = exportSettings({ width: 1920, height: 1080 });

describe.skipIf(!hasPostgres())('worker en marcha', () => {
  let database: TestDatabase;
  let queue: RenderQueue;

  beforeAll(async () => {
    database = await createDatabase();
    queue = createRenderQueue(database.pool, { leaseSeconds: 30, retryBaseSeconds: 30 });
  });
  afterAll(() => database.close());

  /** Un usuario con sus originales y un almacén propio. */
  async function scene(...sources: SourceName[]) {
    const owner = await database.createUser();
    const root = await temporaryFolder();
    await copySources(join(root, 'originales', owner), ...sources);
    const add = (document: ProjectDocument, settings: ExportSettings = small, maxAttempts = 3) =>
      queue.enqueue({ ownerId: owner, document, settings, maxAttempts });
    return { owner, root, add };
  }

  function startWorker(root: string, env: Record<string, string> = {}): Worker {
    const child = spawn(process.execPath, [join(DIST, 'worker.js')], {
      stdio: ['ignore', 'pipe', 'inherit'],
      env: {
        ...process.env,
        DATABASE_URL: database.url,
        RENDER_STORAGE_DIR: root,
        RENDER_WORK_DIR: join(root, 'temporal'),
        RENDER_CHROMIUM_SANDBOX: `${SANDBOX}`,
        RENDER_POLL_SECONDS: '0.1',
        RENDER_HEARTBEAT_SECONDS: '0.3',
        RENDER_LEASE_SECONDS: '2',
        RENDER_RETRY_BASE_SECONDS: '0.2',
        ...env,
      },
    });
    let text = '';
    const log: LogLine[] = [];
    child.stdout?.setEncoding('utf8').on('data', (chunk: string) => {
      const lines = (text + chunk).split('\n');
      const complete = lines.slice(0, -1).slice(log.length);
      log.push(...complete.map((line) => JSON.parse(line) as LogLine));
      text += chunk;
    });
    const exited = new Promise<number | null>((resolve) => child.once('exit', resolve));
    onTestFinished(async () => {
      child.kill('SIGTERM');
      await exited;
    });
    return { process: child, pid: child.pid ?? -1, log, output: () => text, exited };
  }

  const row = async (id: string) => {
    const { rows } = await database.pool.query('select * from public.render_jobs where id = $1', [
      id,
    ]);
    return rows[0];
  };
  const finished = (id: string, seconds = 40) =>
    until(async () => {
      const job = await row(id);
      return job.finished_at !== null && job;
    }, seconds);
  const running = (id: string) =>
    until(async () => {
      const job = await row(id);
      return job.status === 'running' && job.progress > 0 && job;
    });
  const files = async (folder: string) =>
    (await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => []))
      .filter((entry) => entry.isFile())
      .map(({ parentPath, name }) => join(parentPath, name));
  const outputs = (root: string) => files(join(root, 'salidas'));

  const shortVideo = () => project([track('video', [mediaClip({ assetId: 'rgb', seconds: 1 })])]);

  test('dos workers se reparten los trabajos sin repetir ninguno', async () => {
    const { root, owner, add } = await scene('rgb');
    const document = await shortVideo();
    const ids = await Promise.all(Array.from({ length: 8 }, () => add(document)));
    const workers = [startWorker(root), startWorker(root)];
    for (const id of ids) {
      const job = await finished(id);
      expect(job).toMatchObject({ status: 'succeeded', attempts: 1, progress: 1 });
      const path = join(root, 'salidas', job.output_key);
      expect(job.output_key.startsWith(`${owner}/${id}/`)).toBe(true);
      expect((await stat(path)).size).toBe(Number(job.output_bytes));
    }
    expect(await outputs(root)).toHaveLength(8);
    const started = workers.map(({ log }) =>
      log.filter(({ event }) => event === 'job-started').map(({ job }) => job),
    );
    expect(started.flat().sort()).toEqual([...ids].sort());
    // Los dos han trabajado.
    for (const jobs of started) expect(jobs.length).toBeGreaterThan(0);
  });

  test('si matan al worker a mitad, otro termina el trabajo', async () => {
    const { root, add } = await scene('hd30');
    const document = await project([track('video', [mediaClip({ assetId: 'hd30', seconds: 2 })])]);
    const id = await add(document, exportSettings({ width: 1280, height: 720 }));
    const victim = startWorker(root);
    const before = await running(id);
    const processes = await descendants(victim.pid);
    expect(processes.map(({ name }) => name)).toContain('ffmpeg');
    victim.process.kill('SIGKILL');
    await victim.exited;
    // Sin su worker, Chromium y FFmpeg pierden sus tuberías y acaban solos.
    await until(async () => (await survivors(processes)).length === 0, 10);
    expect((await row(id)).status).toBe('running');

    const rescuer = startWorker(root);
    const job = await finished(id);
    expect(job).toMatchObject({ status: 'succeeded', attempts: 2 });
    expect(job.lease_token).toBeNull();
    expect(job.output_key).not.toContain(before.lease_token);
    const produced = await outputs(root);
    expect(produced).toHaveLength(1);
    expect((await probe(produced[0] ?? '')).streams[0]).toMatchObject({ nb_read_frames: '50' });
    // Y se ha recogido lo que el muerto dejó en la carpeta temporal.
    const left = await readdir(join(root, 'temporal'));
    expect(left.every((name) => name.startsWith(`${rescuer.pid}-`))).toBe(true);
  });

  test('cancelar detiene los procesos y no deja archivos', async () => {
    const { root, owner, add } = await scene('hd30');
    const id = await add(await benchmarkProject(), FULL_HD);
    const worker = startWorker(root);
    await running(id);
    const processes = await descendants(worker.pid);
    expect(processes.length).toBeGreaterThan(3);
    expect(await queue.cancel(id, owner)).toBe(true);
    await until(async () => (await survivors(processes)).length === 0, 10);
    await until(() => worker.log.find(({ event }) => event === 'job-abandoned'));
    expect(await row(id)).toMatchObject({ status: 'canceled', error_code: null });
    expect(await outputs(root)).toEqual([]);
    await until(async () => (await files(join(root, 'temporal'))).length === 0, 5);
    // El worker sigue disponible.
    await copySources(join(root, 'originales', owner), 'rgb');
    expect(await finished(await add(await shortVideo()))).toMatchObject({ status: 'succeeded' });
  });

  test('un worker sin reserva no pisa el resultado de otro', async () => {
    const { root, add } = await scene('hd30');
    const id = await add(await benchmarkProject(), FULL_HD);
    const worker = startWorker(root);
    await running(id);
    // Como si otro worker lo hubiera recogido y terminado mientras este seguía.
    await database.pool.query(
      `update public.render_jobs set status = 'succeeded', progress = 1, output_key = 'de-otro',
         output_bytes = 1, finished_at = now(), lease_token = null, lease_expires_at = null
       where id = $1`,
      [id],
    );
    await until(() => worker.log.find(({ event }) => event === 'job-abandoned'));
    expect(await row(id)).toMatchObject({ status: 'succeeded', output_key: 'de-otro' });
    expect(await outputs(root)).toEqual([]);
  });

  test('un fallo pasajero se reintenta; uno permanente, no', async () => {
    const { root, add } = await scene('falso', 'rgb');
    // La carpeta de salidas no se puede crear: es un archivo.
    await writeFile(join(root, 'salidas'), '');
    const worker = startWorker(root, { RENDER_RETRY_BASE_SECONDS: '1' });

    const flaky = await add(await shortVideo());
    await until(() => worker.log.find(({ job, again }) => job === flaky && again === true));
    await rm(join(root, 'salidas'));
    await mkdir(join(root, 'salidas'));
    const recovered = await finished(flaky);
    expect(recovered.status).toBe('succeeded');
    expect(recovered.attempts).toBeGreaterThan(1);

    const unreadable = await add(
      await project([track('video', [mediaClip({ assetId: 'falso', seconds: 1 })])]),
    );
    const invalid = await add({ schemaVersion: 2 } as unknown as ProjectDocument);
    const missing = await add(
      await project([track('video', [mediaClip({ assetId: 'claqueta', seconds: 1 })])]),
    );
    const tooBig = await add(await shortVideo(), exportSettings({ width: 7680, height: 4320 }));
    for (const [id, code] of [
      [unreadable, 'media-unreadable'],
      [invalid, 'invalid-document'],
      [missing, 'media-missing'],
      [tooBig, 'limit-exceeded'],
    ] as const) {
      expect(await finished(id)).toMatchObject({ status: 'failed', attempts: 1, error_code: code });
    }
  });

  test('un fallo pasajero que no se arregla agota los intentos', async () => {
    const { root, add } = await scene('rgb');
    const id = await add(await shortVideo(), small, 2);
    startWorker(root, { RENDER_FFMPEG_PATH: '/no/existe/ffmpeg' });
    expect(await finished(id)).toMatchObject({
      status: 'failed',
      attempts: 2,
      error_code: 'encoder-failed',
    });
  });

  test('SIGTERM devuelve el trabajo a la cola sin gastar el intento', async () => {
    const { root, add } = await scene('hd30');
    const id = await add(await benchmarkProject(), FULL_HD);
    const worker = startWorker(root);
    await running(id);
    const processes = await descendants(worker.pid);
    const asked = performance.now();
    worker.process.kill('SIGTERM');
    expect(await worker.exited).toBe(0);
    expect(performance.now() - asked).toBeLessThan(8000);
    expect(await row(id)).toMatchObject({ status: 'queued', attempts: 0, lease_token: null });
    expect(await survivors(processes)).toEqual([]);
    expect(await readdir(join(root, 'temporal'))).toEqual([]);
    await queue.cancel(id, (await row(id)).owner_id);
  });

  test('los registros son JSON y no llevan datos de nadie', async () => {
    const { root, owner, add } = await scene('rgb');
    const document = await project([
      track('video', [mediaClip({ assetId: 'rgb', seconds: 1 })]),
      track('text', [title('Texto confidencial', 0, 1)]),
    ]);
    const id = await add({ ...document, name: 'Proyecto confidencial' });
    const worker = startWorker(root);
    await finished(id);
    await until(() => worker.log.find(({ event }) => event === 'job-succeeded'));
    for (const secret of ['confidencial', owner, 'rgb.mp4', database.url]) {
      expect(worker.output()).not.toContain(secret);
    }
  });

  test('no arranca con una configuración incompleta, y no enseña la contraseña', async () => {
    const worker = startWorker(await temporaryFolder(), {
      DATABASE_URL: 'mysql://usuario:contraseña@servidor/x',
      RENDER_CONCURRENCY: 'muchos',
    });
    expect(await worker.exited).toBe(1);
    await until(() => worker.log.length > 0);
    expect(worker.output()).toMatch(/DATABASE_URL.*RENDER_CONCURRENCY/s);
    expect(worker.output()).not.toContain('contraseña@');
  });
});
