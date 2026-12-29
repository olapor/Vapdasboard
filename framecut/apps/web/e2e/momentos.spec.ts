import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { expectAccessible } from './helpers';

const FLAT = `Entonces estuvimos hablando un rato con la gente que había allí por la mañana. Y eso fue
  más o menos lo que pasó durante toda la visita al local. Pues bueno, luego seguimos andando por la calle
  hasta que llegamos al coche. Como decía, la reunión fue larga y salimos bastante cansados de allí. `;
const HOOK = `¿Sabes cuánto dinero pierdes cada mes por no mirar tus facturas? Yo perdía 40 euros al mes
  y no me daba cuenta. Llamé a la compañía, pedí la tarifa nueva y en diez minutos estaba cambiado. `;
const WORDS = (FLAT + HOOK + FLAT + FLAT)
  .trim()
  .split(/\s+/)
  .map((word, index) => ({ start: index * 0.4, end: index * 0.4 + 0.4, text: ` ${word}` }));

/** El modelo de voz pesa 94 MB: aquí contesta uno de mentira con lo que se dice. */
const fakeSpeech = (page: Page) =>
  page.addInitScript((words) => {
    localStorage.setItem('framecut-tutorial', '1');
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, message: unknown, ...rest: unknown[]) {
      if (typeof message === 'object' && message !== null && 'precise' in message) {
        const event = new MessageEvent('message', { data: { type: 'done', words } });
        setTimeout(() => this.dispatchEvent(event), 50);
        return;
      }
      Reflect.apply(post, this, [message, ...rest]);
    } as typeof post;
  }, WORDS);

async function findMoments(page: Page, file: string) {
  await page.goto('/automatizar');
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Elegir vídeos' }).click();
  await (await picker).setFiles(file);
  await page.getByRole('button', { name: 'Más opciones' }).click();
  await page.getByLabel('Partir en trozos').selectOption('30');
  await page.getByLabel('Qué partes hago').selectOption('3');
  await expect(page.getByLabel('Verlos y elegir antes de crearlos')).toBeChecked();
  await page.getByRole('button', { name: 'Crear vídeo' }).click();
  await expect(page.getByRole('heading', { name: 'Elige los momentos' })).toBeVisible({
    timeout: 30_000,
  });
}

let folder = '';
let long = '';
test.beforeAll(() => {
  // No en la carpeta de resultados: se vacía al empezar cada prueba.
  folder = mkdtempSync(path.join(tmpdir(), 'framecut-momentos-'));
  long = path.join(folder, 'podcast.mp4');
  const seconds = String(Math.ceil(WORDS.length * 0.4) + 1);
  const inputs = ['testsrc2=s=640x360:r=25', 'sine=f=300'].flatMap((source) => [
    ...['-f', 'lavfi', '-t', seconds, '-i', source],
  ]);
  const video = ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'];
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, ...video, '-c:a', 'aac', long]);
});
test.afterAll(() => rmSync(folder, { recursive: true, force: true }));
test.beforeEach(({ page }) => fakeSpeech(page));

test('de un vídeo largo, momentos con nota que se ven y se eligen antes de crearlos', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await findMoments(page, long);
  const moments = page.getByRole('region', { name: 'Elige los momentos' });
  const rows = moments.getByRole('listitem');
  await expect(rows.first()).toContainText('¿Sabes cuánto dinero');
  await expect(rows.first()).toContainText('Empieza con una pregunta');
  const scores = await rows.locator('strong > [aria-hidden]').allInnerTexts();
  expect(scores.map(Number)).toEqual(scores.map(Number).sort((a, b) => b - a));
  await expectAccessible(page);
  await page.screenshot({ path: test.info().outputPath('momentos.png'), fullPage: true });

  await moments.getByRole('button', { name: 'Ver el momento 1' }).click();
  const at = () =>
    moments.locator('video').evaluate((video: HTMLVideoElement) => video.currentTime);
  await expect.poll(at).toBeGreaterThan(20);

  // Nada se ha creado todavía. Se deja solo el mejor.
  await expect(page.getByRole('button', { name: 'Guardar', exact: true })).toHaveCount(0);
  for (const box of (await moments.getByRole('checkbox').all()).slice(1)) await box.uncheck();
  await moments.getByRole('button', { name: 'Crear 1 clip' }).click();
  await expect(page.getByText('Terminado')).toBeVisible({ timeout: 120_000 });
  await expect(page.getByRole('button', { name: 'Guardar', exact: true })).toHaveCount(1);
  await expect(page.getByText(/1080 × 1920/)).toBeVisible();
});

test('se puede no hacer ninguno, y parar mientras se elige', async ({ page }) => {
  await findMoments(page, long);
  await page.getByRole('button', { name: 'No hacer ninguno' }).click();
  await expect(page.getByText('Terminado')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Guardar', exact: true })).toHaveCount(0);

  await findMoments(page, long);
  await page.getByRole('button', { name: 'Parar' }).click();
  await expect(page.getByText('Parado')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Elige los momentos' })).toHaveCount(0);
});

test('busca por tema y saca dos versiones de un clip con su titular', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/automatizar');
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Elegir vídeos' }).click();
  await (await picker).setFiles(long);
  await page.getByRole('button', { name: 'Más opciones' }).click();
  await page.getByLabel('Partir en trozos').selectOption('15');
  await page.getByLabel('Qué partes hago').selectOption('3');
  await page.getByLabel('De qué tienen que hablar').fill('factura');
  await page.getByLabel('Versiones de cada clip').selectOption('2');
  await page.getByLabel('Titular con la primera frase de cada momento').check();
  await page.getByLabel('Encaje').selectOption('cover');
  await page.getByRole('button', { name: 'Ver los estilos' }).click();
  const styles = page.getByRole('dialog', { name: 'Estilos de subtítulo' });
  await expectAccessible(page);
  await page.screenshot({ path: test.info().outputPath('estilos.png') });
  await styles.getByRole('button', { name: 'Titular' }).click();
  await expect(page.getByLabel('Subtítulos automáticos')).toHaveValue('impact');
  await expectAccessible(page);
  await page.screenshot({ path: test.info().outputPath('opciones.png'), fullPage: true });
  await page.getByRole('button', { name: 'Crear vídeo' }).click();

  const rows = page.getByRole('region', { name: 'Elige los momentos' }).getByRole('listitem');
  await expect(rows.first()).toContainText('Habla de lo que buscas', { timeout: 30_000 });
  for (const row of await rows.all()) await expect(row).toContainText('facturas');
  for (const box of (await rows.getByRole('checkbox').all()).slice(1)) await box.uncheck();
  await page.getByRole('button', { name: 'Crear 1 clip' }).click();
  await expect(page.getByText('Terminado')).toBeVisible({ timeout: 120_000 });
  await expect(page.getByRole('button', { name: 'Guardar', exact: true })).toHaveCount(2);
  await expect(page.getByText('podcast · Versión 2').first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('versiones.png'), fullPage: true });
});
