import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { choose, createProject, expectAccessible, openInspector, openTab } from './helpers';
import { seek } from './monitor-helpers';

/** Cuántos píxeles del monitor son amarillos y cuántos blancos, y dónde queda el centro de los amarillos. */
const colors = (page: Page) =>
  page.locator('[data-editor-panel="monitor"] canvas').evaluate((canvas: HTMLCanvasElement) => {
    const copy = new OffscreenCanvas(canvas.width, canvas.height);
    const context = copy.getContext('2d');
    if (!context) throw new Error('Sin contexto');
    context.drawImage(canvas, 0, 0);
    const { data } = context.getImageData(0, 0, copy.width, copy.height);
    let [yellow, white, sum] = [0, 0, 0];
    for (let i = 0; i < data.length; i += 4) {
      const [r = 0, g = 0, b = 0] = data.subarray(i, i + 3);
      if (r > 200 && g > 150 && b < 90) {
        yellow++;
        sum += (i / 4) % copy.width;
      } else if (r > 220 && g > 220 && b > 220) white++;
    }
    return { yellow, white, center: yellow ? sum / yellow / copy.width : 0 };
  });

test('aplica una plantilla y la palabra resaltada avanza con el tiempo', async ({ page }) => {
  await createProject(page, 'Karaoke');
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: 'letra.srt',
      mimeType: 'application/x-subrip',
      buffer: Buffer.from('1\n00:00:00,000 --> 00:00:04,000\nHOLA HOLA HOLA HOLA\n'),
    });
  await openTab(page, 'Subtítulos');
  await page.getByRole('button', { name: 'Estilos', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Estilos de subtítulo' });
  await expect(dialog.getByRole('listitem')).toHaveCount(32);
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Karaoke' }).click();
  await expect(dialog).toHaveCount(0);

  await openTab(page, 'Timeline');
  // «Karaoke» colorea lo ya dicho: cada vez hay más amarillo y menos blanco.
  await seek(page, '0:10');
  await expect.poll(async () => (await colors(page)).yellow).toBeGreaterThan(20);
  const start = await colors(page);
  await seek(page, '2:10');
  await expect.poll(async () => (await colors(page)).yellow).toBeGreaterThan(start.yellow * 2);
  expect((await colors(page)).white).toBeLessThan(start.white);
  await seek(page, '3:20');
  await expect.poll(async () => (await colors(page)).white).toBe(0);

  await openInspector(page);
  // En un teléfono el panel empequeñece la imagen: se compara con lo que hay ahora.
  const { yellow: all } = await colors(page);
  const inspector = page.locator('[data-editor-panel="inspector"]');
  await inspector.getByRole('button', { name: 'Palabra que suena', exact: true }).click();
  await choose(page, 'Cómo se resalta', 'Con otro color');
  // Ahora solo se colorea la que suena, que es la última.
  await expect.poll(async () => (await colors(page)).white).toBeGreaterThan(all * 0.5);
  expect((await colors(page)).center).toBeGreaterThan(0.55);
  await choose(page, 'Cómo se resalta', 'Sin resaltar');
  await expect.poll(async () => (await colors(page)).yellow).toBe(0);
  await page.getByRole('button', { name: /^Deshacer/ }).click();
  await expect.poll(async () => (await colors(page)).yellow).toBeGreaterThan(20);
});
