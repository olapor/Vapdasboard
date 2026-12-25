import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Pool } from 'pg';
import { readWorkerConfig } from './config';
import type { WorkerConfig } from './config';
import { createLogger } from './log';
import { createRenderQueue } from './queue/render-queue';
import { readPage } from './render/stage';
import { runWorker } from './render-worker';
import { createLocalStorage } from './storage/local-storage';
import { createWorkDirectory } from './work-directory';

const logger = createLogger();

const openPool = ({ databaseUrl, worker }: WorkerConfig): Pool => {
  const pool = new Pool({
    connectionString: databaseUrl,
    // Una para tomar trabajos o cerrarlos y otra para que los latidos no esperen.
    max: worker.concurrency + 1,
    connectionTimeoutMillis: 10_000,
    query_timeout: 15_000,
    application_name: 'framecut-render',
  });
  // Una conexión ociosa que se corta no debe tumbar el proceso.
  pool.on('error', (error) => logger.error('database-connection', error));
  return pool;
};

async function main(): Promise<void> {
  const config = readWorkerConfig(process.env);
  const stop = new AbortController();
  for (const name of ['SIGTERM', 'SIGINT'] as const) {
    process.on(name, () => {
      logger.info('worker-stopping', { signal: name });
      stop.abort();
    });
  }
  const directory = await createWorkDirectory(config.workDirectory);
  // También la carpeta de perfil de Chromium, que elige Playwright.
  process.env.TMPDIR = directory;
  const pool = openPool(config);
  try {
    const page = await readPage(join(import.meta.dirname, 'page'));
    logger.info('worker-started', { concurrency: config.worker.concurrency });
    await runWorker(
      {
        queue: createRenderQueue(pool, config.worker),
        storage: createLocalStorage(config.storageDirectory),
        tools: { ...config.tools, page },
        limits: config.limits,
        settings: config.worker,
        directory,
        logger,
      },
      stop.signal,
    );
  } finally {
    await pool.end();
    await rm(directory, { recursive: true, force: true });
    logger.info('worker-stopped');
  }
}

main().catch((error: unknown) => {
  logger.error('worker-failed', error);
  process.exitCode = 1;
});
