import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  createProject,
  expectAccessible,
  fixture,
  importFiles,
  openInspector,
  openTab,
} from './helpers';
import { readFileSync } from 'node:fs';

const clips = (page: Page) => page.locator('[data-clip-id]');
const named = (page: Page, name: string | RegExp) => clips(page).getByRole('button', { name });
const position = (page: Page) => page.getByLabel('Posición del cabezal');

async function seek(page: Page, time: string) {
  await position(page).fill(time);
  await position(page).press('Enter');
}

async function withClips(page: Page, ...files: string[]) {
  await createProject(page, 'Montaje');
  await importFiles(page, ...files);
  for (const name of files) {
    await page.getByRole('button', { name: `Añadir ${name} a la timeline` }).click();
  }
  await openTab(page, 'Timeline');
  await expect(clips(page)).toHaveCount(files.length);
}

/** El menú sirve igual con ratón que con el dedo. */
async function action(page: Page, name: string) {
  await page.getByRole('button', { name: 'Más acciones' }).click();
  await page.getByRole('menuitem', { name }).first().click();
}

test('copiar, cortar, pegar y duplicar desde el menú, sin pisar nada', async ({ page }) => {
  await withClips(page, 'h264-aac.mp4');
  await named(page, 'h264-aac.mp4').click();
  await action(page, 'Duplicar');
  await expect(clips(page)).toHaveCount(2);
  await expect(named(page, /V1, de 00:00:03:00 a 00:00:06:00/)).toBeVisible();

  // En el segundo 1 ya hay un clip: lo pegado va a una pista nueva.
  await action(page, 'Copiar');
  await seek(page, '1:00');
  await action(page, 'Pegar en el cabezal');
  await expect(named(page, /V2, de 00:00:01:00 a 00:00:04:00/)).toBeVisible();
  // Se deshace de una vez, pista incluida.
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(clips(page)).toHaveCount(2);
  await expect(page.getByText('V2', { exact: true })).toHaveCount(0);

  await named(page, /de 00:00:03:00/).click();
  await action(page, 'Cortar');
  await expect(clips(page)).toHaveCount(1);
  await seek(page, '5:00');
  await action(page, 'Pegar en el cabezal');
  await expect(named(page, /V1, de 00:00:05:00 a 00:00:08:00/)).toBeVisible();

  await page.getByRole('button', { name: 'Más acciones' }).click();
  await expectAccessible(page);
});

test('separar el audio, quitar silencios y normalizar', async ({ page }) => {
  await withClips(page, 'h264-aac.mp4', 'tono-silencio.mp3');
  await named(page, 'h264-aac.mp4').click();
  await action(page, 'Separar audio');
  await expect(clips(page)).toHaveCount(3);
  // A1 está ocupada por el tono: el sonido va a otra pista de audio.
  await expect(named(page, /h264-aac\.mp4.*pista A2/)).toBeVisible();

  await named(page, 'tono-silencio.mp3').click();
  await openInspector(page);
  await page.getByRole('button', { name: 'Silencios' }).click();
  const dialog = page.getByRole('dialog', { name: 'Quitar silencios' });
  await expect(dialog.getByRole('status')).toContainText(/\d+ silencios?:/);
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Quitar silencios' }).click();
  await expect(dialog).toBeHidden();
  await openTab(page, 'Timeline');
  const after = await named(page, 'tono-silencio.mp3').first().getAttribute('aria-label');
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(named(page, 'tono-silencio.mp3')).not.toHaveAttribute('aria-label', after ?? '');

  await named(page, 'tono-silencio.mp3').click();
  await openInspector(page);
  await page.getByRole('button', { name: 'Normalizar' }).click();
  await expect(page.getByRole('textbox', { name: 'Volumen (%)' })).not.toHaveValue('100');

  await page.getByRole('button', { name: 'Bajo la voz' }).click();
  await expect(
    page.getByRole('button', { name: /Keyframe siguiente|keyframe.*Volumen/i }).first(),
  ).toBeVisible();
});

test('pistas: cambiar nombre, ordenar y cerrar huecos', async ({ page }) => {
  await withClips(page, 'naranja.png');
  await named(page, 'naranja.png').click();
  await action(page, 'Cortar');
  await seek(page, '4:00');
  await action(page, 'Pegar en el cabezal');
  const menu = page.getByRole('button', { name: /Opciones.*V1/ });
  await menu.click();
  await page.getByRole('menuitem', { name: 'Cerrar huecos' }).click();
  await expect(named(page, /V1, de 00:00:00:00/)).toBeVisible();

  await menu.click();
  await page.getByRole('menuitem', { name: 'Cambiar nombre de la pista' }).click();
  await page.getByRole('textbox', { name: 'Nombre', exact: true }).fill('Fondo');
  await page.getByRole('button', { name: 'Guardar nombre' }).click();
  await expect(named(page, /pista Fondo/)).toBeVisible();

  const rows = page.locator('[data-track-id]');
  const last = await rows.last().getAttribute('data-track-id');
  await page.getByRole('button', { name: /Opciones.*A1/ }).click();
  await page.getByRole('menuitem', { name: 'Subir pista' }).click();
  await expect(rows.first()).toHaveAttribute('data-track-id', last ?? '');
});

test.describe('con teclado y ratón', () => {
  test.skip(({ isMobile }) => isMobile, 'Atajos, botón derecho y recuadro son de escritorio.');

  test('atajos y copiar el aspecto', async ({ page }) => {
    await withClips(page, 'h264-aac.mp4', 'naranja.png');
    await seek(page, '1:00');
    await named(page, 'h264-aac.mp4').click();
    await page.keyboard.press('q');
    await expect(named(page, /h264-aac.*de 00:00:00:00 a 00:00:02:00/)).toBeVisible();
    await expect(named(page, /naranja.*de 00:00:02:00/)).toBeVisible();
    await expect(position(page)).toHaveValue('00:00:00:00');
    await seek(page, '1:00');
    await named(page, 'h264-aac.mp4').click();
    await page.keyboard.press('w');
    await expect(named(page, /naranja.*de 00:00:01:00/)).toBeVisible();

    await named(page, 'naranja.png').click();
    await page.keyboard.press('Control+c');
    await page.keyboard.press('Control+v');
    await expect(clips(page)).toHaveCount(3);
    await page.keyboard.press('Control+z');
    await expect(clips(page)).toHaveCount(2);

    await named(page, 'naranja.png').click();
    await page.getByRole('textbox', { name: 'Escala (%)' }).fill('50');
    await page.getByRole('textbox', { name: 'Escala (%)' }).press('Enter');
    await action(page, 'Copiar aspecto');
    await named(page, 'h264-aac.mp4').click();
    await action(page, 'Pegar aspecto');
    await expect(page.getByRole('textbox', { name: 'Escala (%)' })).toHaveValue('50');
  });

  test('botón derecho y selección con recuadro', async ({ page }) => {
    await withClips(page, 'h264-aac.mp4', 'naranja.png');
    await page.keyboard.press('Escape');
    await named(page, 'naranja.png').click({ button: 'right' });
    await expect(named(page, 'naranja.png')).toHaveAttribute('aria-pressed', 'true');
    await expectAccessible(page);
    await page.getByRole('menuitem', { name: 'Eliminar', exact: false }).first().click();
    await expect(clips(page)).toHaveCount(1);
    await page.keyboard.press('Control+z');

    const a = await named(page, 'h264-aac.mp4').boundingBox();
    const b = await named(page, 'naranja.png').boundingBox();
    if (!a || !b) throw new Error('Sin clips');
    await page.mouse.move(b.x + b.width + 40, b.y + 30);
    await page.mouse.down();
    await page.mouse.move(b.x + 20, b.y + 10, { steps: 4 });
    await expect(clips(page).locator('[aria-pressed="true"]')).toHaveCount(1);
    await page.mouse.move(a.x + 20, a.y + 10, { steps: 4 });
    await page.mouse.up();
    await expect(clips(page).locator('[aria-pressed="true"]')).toHaveCount(2);
  });

  test('un archivo del dispositivo se coloca donde se suelta', async ({ page }) => {
    await createProject(page, 'Soltar');
    const data = readFileSync(fixture('naranja.png')).toString('base64');
    const transfer = await page.evaluateHandle((base64) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      const result = new DataTransfer();
      result.items.add(new File([bytes], 'naranja.png', { type: 'image/png' }));
      return result;
    }, data);
    const row = page.locator('[data-track-id]').first();
    const box = await row.boundingBox();
    if (!box) throw new Error('Sin pistas');
    const at = { clientX: box.x + 400, clientY: box.y + 20, dataTransfer: transfer };
    await row.dispatchEvent('dragenter', at);
    await row.dispatchEvent('dragover', at);
    await row.dispatchEvent('drop', at);
    await expect(clips(page)).toHaveCount(1);
    await expect(named(page, 'naranja.png')).not.toHaveAttribute('aria-label', /de 00:00:00:00/);
    await expect(page.getByRole('button', { name: /Añadir naranja.png/ })).toHaveCount(1);
  });
});

test('los clips de vídeo enseñan sus fotogramas', async ({ page }) => {
  await withClips(page, 'claqueta.mp4');
  await expect(page.locator('[data-filmstrip]')).not.toHaveAttribute('data-frames', '0');
  const colors = await page.locator('[data-filmstrip]').evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    return new Set(data.filter((_, index) => index % 4 === 3)).size;
  });
  expect(colors).toBeGreaterThan(0);
});

test('congelar un fotograma detiene la imagen y retrasa lo demás', async ({ page }) => {
  await withClips(page, 'h264-aac.mp4', 'naranja.png');
  await seek(page, '1:00');
  await action(page, 'Congelar fotograma');
  await expect(named(page, /h264-aac\.png, pista V1, de 00:00:01:00 a 00:00:03:00/)).toBeVisible();
  await expect(named(page, /h264-aac\.mp4, pista V1, de 00:00:03:00 a 00:00:05:00/)).toBeVisible();
  await expect(named(page, /naranja\.png, pista V1, de 00:00:05:00/)).toBeVisible();
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(clips(page)).toHaveCount(2);
});
