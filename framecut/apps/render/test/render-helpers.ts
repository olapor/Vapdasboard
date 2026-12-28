import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { ExportSettings, ProjectDocument } from '@framecut/core';
import { onTestFinished } from 'vitest';
import { readRenderConfig } from '../src/config';
import { silentLogger } from '../src/log';
import { planRender } from '../src/render/plan';
import { renderProject } from '../src/render/render-project';
import type { RenderRequest, RenderResult } from '../src/render/render-project';
import { readPage } from '../src/render/stage';
import type { PageFiles } from '../src/render/stage';
import { folderSource } from '../src/storage/local-storage';
import { copySources } from './documents';
import type { SourceName } from './documents';

export const run = promisify(execFile);
export const DIST = join(import.meta.dirname, '../dist');
export const PAGE = join(DIST, 'page');

/** Chromium no puede aislarse ejecutado como root, que es lo habitual en integración continua. */
export const SANDBOX = process.getuid?.() !== 0;
export const config = readRenderConfig({
  RENDER_X264_PRESET: process.env.RENDER_X264_PRESET,
  RENDER_CHROMIUM_PATH: process.env.RENDER_CHROMIUM_PATH,
  RENDER_CHROMIUM_SANDBOX: `${SANDBOX}`,
});

export async function temporaryFolder(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'framecut-prueba-'));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  return folder;
}

interface RenderOptions {
  sources?: SourceName[];
  /** Carpeta de medios ya preparada, en lugar de `sources`. */
  folder?: string;
  signal?: AbortSignal;
  limits?: Partial<RenderRequest['limits']>;
  /** En lugar de la página que compone. */
  page?: PageFiles;
  onProgress?: (progress: number) => void;
}

export async function render(
  document: ProjectDocument,
  settings: ExportSettings,
  { sources = [], folder, signal, limits, page, onProgress }: RenderOptions = {},
): Promise<RenderResult> {
  const media = folder ?? (await temporaryFolder());
  await copySources(media, ...sources);
  return renderProject({
    plan: planRender(document, settings, config.limits),
    media: folderSource(media),
    directory: await temporaryFolder(),
    limits: { ...config.limits, ...limits },
    tools: { ...config.tools, page: page ?? (await readPage(PAGE)) },
    signal: signal ?? new AbortController().signal,
    logger: silentLogger,
    ...(onProgress && { onProgress }),
  });
}

export interface Probe {
  streams: Record<string, string | number>[];
  format: Record<string, string>;
}

export async function probe(path: string): Promise<Probe> {
  const args = ['-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json'];
  const { stdout } = await run('ffprobe', [...args, path]);
  return JSON.parse(stdout) as Probe;
}

/** Decodifica con FFmpeg y devuelve los bytes. */
export async function decode(...args: string[]): Promise<Buffer> {
  const { stdout } = await run('ffmpeg', ['-v', 'error', ...args, 'pipe:1'], {
    encoding: 'buffer',
    maxBuffer: 1024 ** 3,
  });
  return stdout;
}

export interface ProcessInfo {
  pid: number;
  parent: number;
  /** Distingue a un proceso de otro que herede su número. */
  started: string;
  name: string;
}

async function listProcesses(): Promise<ProcessInfo[]> {
  const pids = (await readdir('/proc')).filter((name) => /^\d+$/.test(name));
  const all = await Promise.all(
    pids.map(async (pid) => {
      const stat = await readFile(`/proc/${pid}/stat`, 'utf8').catch(() => '');
      const [, name = '', rest = ''] = /^\d+ \((.*)\) (.*)$/s.exec(stat) ?? [];
      const fields = rest.split(' ');
      // Un proceso ya terminado que nadie ha recogido no cuenta.
      if (stat === '' || fields[0] === 'Z') return [];
      return [{ pid: Number(pid), parent: Number(fields[1]), started: fields[19] ?? '', name }];
    }),
  );
  return all.flat();
}

export async function descendants(root: number): Promise<ProcessInfo[]> {
  const all = await listProcesses();
  const children = (pid: number): ProcessInfo[] =>
    all.filter(({ parent }) => parent === pid).flatMap((info) => [info, ...children(info.pid)]);
  return children(root);
}

/** Cuáles de estos procesos siguen vivos. */
export async function survivors(processes: readonly ProcessInfo[]): Promise<ProcessInfo[]> {
  const alive = new Set((await listProcesses()).map(({ pid, started }) => `${pid}@${started}`));
  return processes.filter(({ pid, started }) => alive.has(`${pid}@${started}`));
}

export async function until<T>(
  check: () => Promise<T | undefined | false> | T | undefined | false,
  seconds = 30,
): Promise<T> {
  const deadline = performance.now() + seconds * 1000;
  for (;;) {
    const value = await check();
    if (value !== undefined && value !== false) return value;
    if (performance.now() > deadline) throw new Error(`No ha ocurrido en ${seconds} s`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}
