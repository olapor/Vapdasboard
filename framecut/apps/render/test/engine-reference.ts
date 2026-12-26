import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ProjectDocument } from '@framecut/core';
import { chromium } from 'playwright-core';
import { build } from 'vite';
import { FIXTURES } from './documents';
import { SANDBOX } from './render-helpers';

const ENGINE = join(import.meta.dirname, '../../../packages/engine');
const HARNESS = join(import.meta.dirname, '../../web/e2e/harness/page.ts');

/** La parte que se usa del banco. Sus tipos son de navegador y aquí no se pueden importar. */
interface Harness {
  renderTimes: (
    document: ProjectDocument,
    times: number[],
    options: { width: number; height: number; mode: 'render' },
  ) => Promise<{ pictures: { base64: string }[]; problems: unknown[] }>;
}

async function compileHarness(): Promise<string> {
  const result = await build({
    configFile: false,
    logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' },
    build: { write: false, lib: { entry: HARNESS, formats: ['iife'], name: 'banco' } },
  });
  const [output] = Array.isArray(result) ? result : [result];
  if (!output || !('output' in output)) throw new Error('El banco de pruebas no se ha compilado');
  return output.output[0].code;
}

/**
 * Lo que dibuja el motor en la vista previa: su banco de pruebas, en otro Chromium y buscando cada
 * instante por separado. No comparte nada con el camino de exportación. Devuelve RGBA de arriba abajo.
 */
export async function engineFrames(
  document: ProjectDocument,
  times: number[],
  size: { width: number; height: number },
): Promise<Buffer[]> {
  const code = await compileHarness();
  const browser = await chromium.launch({ chromiumSandbox: SANDBOX });
  try {
    const page = await browser.newPage();
    await page.route('http://localhost/banco', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Banco</title>' }),
    );
    await page.route('http://localhost/archivos/*', async (route) => {
      const id = new URL(route.request().url()).pathname.split('/').at(-1) ?? '';
      const name = document.assets[id]?.name;
      await route.fulfill(name ? { body: await readFile(join(FIXTURES, name)) } : { status: 404 });
    });
    await page.route('http://localhost/fuentes/**', async (route) => {
      const path = new URL(route.request().url()).pathname.replace('/fuentes/', '');
      if (path === 'todas.css') {
        // Sin compilador que las resuelva, las rutas de los paquetes se apuntan a esta misma dirección.
        const sheet = await readFile(join(ENGINE, 'src/fonts.css'), 'utf8');
        await route.fulfill({
          body: sheet.replaceAll("@import '", "@import '/fuentes/"),
          contentType: 'text/css',
        });
        return;
      }
      await route.fulfill({
        body: await readFile(join(ENGINE, 'node_modules', path)),
        contentType: path.endsWith('.css') ? 'text/css' : 'font/woff2',
      });
    });
    await page.goto('http://localhost/banco');
    // El banco no trae las fuentes de la aplicación.
    await page.addStyleTag({ url: '/fuentes/todas.css' });
    await page.evaluate('Promise.all([...document.fonts].map((font) => font.load()))');
    await page.addScriptTag({ content: code });
    const { pictures, problems } = await page.evaluate(
      ([project, list, options]) =>
        (globalThis as unknown as { harness: Harness }).harness.renderTimes(project, list, options),
      [document, times, { ...size, mode: 'render' as const }] as const,
    );
    if (problems.length > 0) throw new Error(JSON.stringify(problems));
    return pictures.map(({ base64 }) => Buffer.from(base64, 'base64'));
  } finally {
    await browser.close();
  }
}
