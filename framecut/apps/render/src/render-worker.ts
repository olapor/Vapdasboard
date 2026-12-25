import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pause } from './abort';
import type { RenderConfig, WorkerSettings } from './config';
import { asFailure } from './failure';
import type { Logger } from './log';
import { holdLease, LeaseLost } from './queue/lease';
import type { ClaimedJob, RenderQueue } from './queue/render-queue';
import { planRender } from './render/plan';
import { renderProject } from './render/render-project';
import type { RenderResult, RenderTools } from './render/render-project';
import type { MediaStorage } from './storage/storage';

export interface WorkerOptions {
  queue: RenderQueue;
  storage: MediaStorage;
  tools: RenderTools;
  limits: RenderConfig['limits'];
  settings: WorkerSettings;
  /** Temporal y exclusiva de este proceso. */
  directory: string;
  logger: Logger;
}

/** El worker se apaga: el trabajo vuelve a la cola como si no se hubiera empezado. */
class Shutdown extends Error {}

const MAX_ERROR_PAUSE = 60;

/** Atiende la cola hasta que se cancele `signal`. Al volver, todos los trabajos están devueltos. */
export async function runWorker(options: WorkerOptions, signal: AbortSignal): Promise<void> {
  const slots = Array.from({ length: options.settings.concurrency }, () => serve(options, signal));
  await Promise.all(slots);
}

/** Un hueco: hace un trabajo detrás de otro. */
async function serve(options: WorkerOptions, signal: AbortSignal): Promise<void> {
  const { queue, settings, logger } = options;
  let failures = 0;
  while (!signal.aborted) {
    let job: ClaimedJob | undefined;
    try {
      job = await queue.claim();
      failures = 0;
    } catch (error) {
      logger.error('claim-failed', error);
      failures++;
    }
    if (job) {
      await attend(job, options, signal);
      continue;
    }
    // Con la base de datos caída se insiste cada vez menos. El azar reparte a los workers.
    const seconds = Math.min(MAX_ERROR_PAUSE, settings.pollSeconds * 2 ** failures);
    await pause(seconds * 1000 * (0.75 + Math.random() / 2), signal);
  }
}

async function attend(
  job: ClaimedJob,
  options: WorkerOptions,
  stopping: AbortSignal,
): Promise<void> {
  const { queue, settings, directory } = options;
  const logger = options.logger.with({ job: job.id, attempt: job.attempt });
  logger.info('job-started');
  const started = performance.now();
  const seconds = () => Math.round((performance.now() - started) / 100) / 10;
  const lease = holdLease(queue, job, settings, logger);
  const workspace = join(directory, job.lease);
  const shutdown = new AbortController();
  const stop = () => shutdown.abort(new Shutdown());
  if (stopping.aborted) stop();
  stopping.addEventListener('abort', stop, { once: true });
  try {
    await mkdir(workspace);
    const signal = AbortSignal.any([lease.signal, shutdown.signal]);
    const result = await produce(job, workspace, options, signal, lease.report, logger);
    const { peakMemory, bytes, seconds: videoSeconds } = result;
    logger.info('job-succeeded', { seconds: seconds(), videoSeconds, bytes, peakMemory });
  } catch (error) {
    await settleFailure(job, error, queue, logger.with({ seconds: seconds() }));
  } finally {
    stopping.removeEventListener('abort', stop);
    await lease.stop();
    await rm(workspace, { recursive: true, force: true }).catch((error: unknown) => {
      logger.error('cleanup-failed', error);
    });
  }
}

async function produce(
  job: ClaimedJob,
  workspace: string,
  { queue, storage, tools, limits }: WorkerOptions,
  signal: AbortSignal,
  onProgress: (progress: number) => void,
  logger: Logger,
): Promise<RenderResult> {
  const result = await renderProject({
    plan: planRender(job.document, job.settings, limits),
    media: storage.sources(job.ownerId),
    directory: workspace,
    limits,
    tools,
    signal,
    logger,
    onProgress,
  });
  // La reserva forma parte de la clave: un worker rezagado nunca escribe sobre el resultado de otro.
  const key = `${job.ownerId}/${job.id}/${job.lease}.mp4`;
  const discard = () =>
    storage.remove(key).catch((error: unknown) => logger.error('cleanup-failed', error));
  try {
    await storage.publish(result.path, key, signal);
  } catch (error) {
    await discard();
    signal.throwIfAborted();
    throw asFailure(error, 'storage-failed');
  }
  // Si la consulta falla no se sabe si llegó a guardarse: el archivo se deja, por si es el bueno.
  if (!(await queue.succeed(job, { key, bytes: result.bytes }))) {
    await discard();
    throw new LeaseLost();
  }
  return result;
}

/** Decide qué pasa con un trabajo que no ha terminado. */
async function settleFailure(
  job: ClaimedJob,
  error: unknown,
  queue: RenderQueue,
  logger: Logger,
): Promise<void> {
  try {
    if (error instanceof LeaseLost) {
      logger.info('job-abandoned', { status: (await queue.status(job.id)) ?? 'deleted' });
      return;
    }
    if (error instanceof Shutdown) {
      logger.info('job-released', { accepted: await queue.release(job) });
      return;
    }
    const failure = asFailure(error);
    const again = failure.transient && job.attempt < job.maxAttempts;
    const accepted = await (again ? queue.retry(job) : queue.fail(job, failure.code));
    logger.error('job-failed', error, { code: failure.code, again, accepted });
  } catch (cause) {
    // Sin base de datos no se puede anotar: la reserva caduca y otro worker lo recoge.
    logger.error('settle-failed', cause);
  }
}
