import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { build } from 'vite';
import { fixture } from '../helpers';

let bundle: Promise<string> | undefined;

async function compile(): Promise<string> {
  const result = await build({
    configFile: false,
    logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      write: false,
      minify: false,
      lib: { entry: `${import.meta.dirname}/page.ts`, formats: ['iife'], name: 'banco' },
    },
  });
  const [output] = Array.isArray(result) ? result : [result];
  if (!output || !('output' in output)) throw new Error('El banco de pruebas no se ha compilado');
  return output.output[0].code;
}

/** Página vacía con el motor cargado y los archivos de prueba disponibles en `/archivos/`. */
export async function openHarness(page: Page): Promise<void> {
  bundle ??= compile();
  const code = await bundle;
  await page.route('**/banco', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Banco</title>' }),
  );
  await page.route('**/archivos/*', async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1) ?? '';
    const body = await readFile(fixture(name)).catch(() => undefined);
    await route.fulfill(body ? { body } : { status: 404 });
  });
  // Misma dirección que la aplicación: WebCodecs exige un origen seguro.
  await page.goto('/banco');
  await page.addScriptTag({ content: code });
}
