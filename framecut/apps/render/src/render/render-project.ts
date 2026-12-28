import { join } from 'node:path';
import { abortable } from '../abort';
import { asFailure, RenderFailure } from '../failure';
import type { Logger } from '../log';
import type { PageJob, PageOutcome } from '../protocol';
import type { MediaSource } from '../storage/storage';
import { launchBrowser, runInBrowser } from './browser';
import type { BrowserOptions } from './browser';
import { startEncoder } from './encoder';
import type { EncoderOptions } from './encoder';
import type { RenderLimits, RenderPlan } from './plan';
import { openStage } from './stage';
import type { PageFiles } from './stage';
import { supervise } from './supervisor';
import type { ProcessLimits, Supervisor } from './supervisor';
import { verifyOutput } from './verify';

export interface RenderTools extends BrowserOptions, EncoderOptions {
  ffprobe: string;
  page: PageFiles;
}

export interface RenderRequest {
  plan: RenderPlan;
  media: MediaSource;
  /** Carpeta vacía y exclusiva de este render. La borra quien la creó. */
  directory: string;
  limits: RenderLimits & ProcessLimits;
  tools: RenderTools;
  signal: AbortSignal;
  logger: Logger;
  /** De 0 a 1. */
  onProgress?: (progress: number) => void;
}

export interface RenderResult {
  path: string;
  bytes: number;
  seconds: number;
  /** Mayor memoria observada de Chromium y FFmpeg. */
  peakMemory: number;
}

/** Produce el MP4 en `directory`. Al volver, bien o mal, no queda ningún proceso en marcha. */
export async function renderProject(request: RenderRequest): Promise<RenderResult> {
  const supervisor = supervise(request.signal, request.limits);
  try {
    const files = await collectMedia(request, supervisor.signal);
    const path = join(request.directory, 'salida.mp4');
    await produce(request, supervisor, files, path);
    const { ffprobe } = request.tools;
    const verified = await verifyOutput(path, request.plan, ffprobe, supervisor.signal);
    return { path, ...verified, peakMemory: supervisor.peakMemory() };
  } catch (error) {
    // Al cancelar, lo que falle después es consecuencia: la causa es la primera.
    supervisor.signal.throwIfAborted();
    throw asFailure(error);
  } finally {
    supervisor.stop();
  }
}

async function collectMedia(
  { plan, media, directory, limits }: RenderRequest,
  signal: AbortSignal,
): Promise<string[]> {
  const files: string[] = [];
  for (const { id, bytes } of plan.assets) {
    signal.throwIfAborted();
    const file = await media.fetch(id, directory, signal).catch((error: unknown) => {
      signal.throwIfAborted();
      throw asFailure(error, 'storage-failed');
    });
    if (!file) throw new RenderFailure('media-missing', id);
    if (file.bytes > limits.maxSourceBytes) {
      throw new RenderFailure('limit-exceeded', `${id}: ${file.bytes} B`);
    }
    // Un archivo a medias se vería congelado desde el corte, sin ningún error.
    if (file.bytes !== bytes) {
      throw new RenderFailure('media-unreadable', `${id}: ${file.bytes} B en vez de ${bytes} B`);
    }
    files.push(file.path);
  }
  return files;
}

type Cleanup = () => Promise<unknown>;

async function produce(
  request: RenderRequest,
  supervisor: Supervisor,
  files: string[],
  path: string,
): Promise<void> {
  const cleanups: Cleanup[] = [];
  try {
    await compose(request, supervisor, files, path, (cleanup) => cleanups.push(cleanup));
  } catch (error) {
    // Antes de limpiar: matar a FFmpeg también es un fallo suyo, y taparía el primero.
    supervisor.abort(error);
    throw error;
  } finally {
    for (const cleanup of cleanups.reverse()) {
      await cleanup().catch((error: unknown) => {
        request.logger.error('cleanup-failed', error);
      });
    }
  }
}

async function compose(
  { plan, tools, logger, onProgress }: RenderRequest,
  supervisor: Supervisor,
  files: string[],
  path: string,
  defer: (cleanup: Cleanup) => void,
): Promise<void> {
  const { signal } = supervisor;
  signal.throwIfAborted();
  const encoder = startEncoder(plan, path, tools);
  defer(async () => {
    encoder.kill();
    await encoder.finished.catch(() => undefined);
  });
  supervisor.watch(encoder.pid);
  // Si FFmpeg muere, la página se queda esperando respuesta: es esto lo que la interrumpe.
  encoder.finished.catch(supervisor.abort);

  const stage = await openStage({
    plan,
    page: tools.page,
    video: encoder.video,
    audio: encoder.audio,
    onFrame(sent) {
      supervisor.progress();
      onProgress?.(sent / plan.frames);
    },
    onBlocked: () => logger.warn('external-request-blocked'),
  });
  defer(() => stage.close());

  const browser = await launchBrowser(stage.host, tools, (text) => {
    logger.warn('page-error', { text: text.slice(0, 500) });
  });
  defer(() => browser.kill());
  supervisor.watch(browser.pid);

  const outcome = await runInBrowser(browser, signal, stage.url, pageJob(plan), files);
  assertComposed(outcome);
  supervisor.progress();
  await abortable(encoder.finished, signal);
}

const pageJob = ({ document, settings, frames, samples, assets }: RenderPlan): PageJob => ({
  document,
  settings,
  frames,
  samples,
  assetIds: assets.map(({ id }) => id),
});

function assertComposed(outcome: PageOutcome): void {
  if (outcome.ok) return;
  if (outcome.reason === 'graphics') throw new RenderFailure('browser-failed', 'sin WebGL2');
  const { problem, assetId } = outcome;
  throw new RenderFailure(problem === 'missing' ? 'media-missing' : 'media-unreadable', assetId);
}
