import { mkdir, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { readRenderConfig } from './config';
import { asFailure } from './failure';
import { createLogger } from './log';
import { planRender } from './render/plan';
import { renderProject } from './render/render-project';
import { readPage } from './render/stage';
import { folderSource, moveAtomically } from './storage/local-storage';
import { createWorkDirectory } from './work-directory';

const USAGE = `Uso: pnpm --filter @framecut/render render <documento.json> <carpeta-medios> <salida.mp4> [ajustes.json]

Cada archivo de la carpeta se llama como la clave de su recurso en el documento, con o sin extensión.
Sin ajustes, se exporta con el tamaño y la frecuencia del proyecto a 8 Mb/s.`;

/** pnpm cambia a la carpeta del paquete: las rutas son relativas a donde se escribió la orden. */
const fromCaller = (path: string) => resolve(process.env.INIT_CWD ?? process.cwd(), path);

const readJson = async (path: string): Promise<unknown> =>
  JSON.parse(await readFile(fromCaller(path), 'utf8'));

function defaultSettings(document: unknown): unknown {
  const { settings } = document as { settings?: Record<string, unknown> };
  return {
    width: settings?.width,
    height: settings?.height,
    frameRate: settings?.frameRate,
    videoBitrate: 8_000_000,
    audioBitrate: 192_000,
  };
}

async function main(args: string[]): Promise<void> {
  const [documentPath, mediaFolder, outputPath, settingsPath] = args;
  if (!documentPath || !mediaFolder || !outputPath) {
    console.error(USAGE);
    process.exitCode = 2;
    return;
  }
  const { tools, limits, workDirectory } = readRenderConfig(process.env);
  const document = await readJson(documentPath);
  const settings = settingsPath ? await readJson(settingsPath) : defaultSettings(document);
  const plan = planRender(document, settings, limits);
  const interrupt = new AbortController();
  for (const name of ['SIGINT', 'SIGTERM'] as const) {
    process.once(name, () => interrupt.abort(new Error(`Interrumpido (${name})`)));
  }
  const temporary = await createWorkDirectory(workDirectory);
  // También la carpeta de perfil de Chromium, que elige Playwright.
  process.env.TMPDIR = temporary;
  const started = performance.now();
  try {
    const directory = join(temporary, 'trabajo');
    await mkdir(directory);
    const { path, ...result } = await renderProject({
      plan,
      directory,
      limits,
      media: folderSource(fromCaller(mediaFolder)),
      tools: { ...tools, page: await readPage(join(import.meta.dirname, 'page')) },
      signal: interrupt.signal,
      logger: createLogger((line) => process.stderr.write(line)),
      onProgress: showProgress,
    });
    await moveAtomically(path, fromCaller(outputPath));
    const renderSeconds = Math.round(performance.now() - started) / 1000;
    console.log(JSON.stringify({ ...result, frames: plan.frames, renderSeconds }));
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

function showProgress(progress: number): void {
  if (process.stderr.isTTY) process.stderr.write(`\r${Math.floor(progress * 100)} %`);
}

main(process.argv.slice(2)).catch((error: unknown) => {
  const logger = createLogger((line) => process.stderr.write(line));
  logger.error('render-failed', error, { code: asFailure(error).code });
  process.exitCode = 1;
});
