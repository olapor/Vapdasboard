import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import {
  createProject,
  expectAccessible,
  importFiles,
  openInspector,
  openTab,
  saved,
} from './helpers';

const clips = (page: Page) => page.locator('[data-clip-id]');
const clip = (page: Page, name: string) => clips(page).getByRole('button', { name });
const position = (page: Page) => page.getByLabel('Posición del cabezal');

/** Crea un proyecto con estos archivos ya colocados uno detrás de otro. */
async function withClips(page: Page, ...files: string[]) {
  await createProject(page, 'Montaje');
  await importFiles(page, ...files);
  for (const name of files) {
    await page.getByRole('button', { name: `Añadir ${name} a la timeline` }).click();
  }
  await openTab(page, 'Timeline');
  await expect(clips(page)).toHaveCount(files.length);
  await position(page).fill('0');
  await position(page).press('Enter');
}

async function box(locator: Locator) {
  const result = await locator.boundingBox();
  if (!result) throw new Error('Elemento sin tamaño');
  return result;
}

async function drag(page: Page, target: Locator, dx: number, dy = 0, at = 0.5) {
  const { x, y, width, height } = await box(target);
  const startX = x + width * at;
  const startY = y + height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + dx / 2, startY + dy / 2, { steps: 3 });
  await page.mouse.move(startX + dx, startY + dy, { steps: 3 });
  await page.mouse.up();
}

const range = (page: Page, name: string) => clip(page, name).getAttribute('aria-label');

test('montar con los botones y el inspector, guardar y deshacer', async ({ page }) => {
  await withClips(page, 'h264-aac.mp4', 'naranja.png', 'tono-silencio.mp3');
  expect(await range(page, 'h264-aac.mp4')).toContain('pista V1, de 00:00:00:00 a 00:00:03:00');
  expect(await range(page, 'naranja.png')).toContain('pista V1, de 00:00:03:00 a 00:00:08:00');
  expect(await range(page, 'tono-silencio.mp3')).toContain('pista A1, de 00:00:00:00');
  await expectAccessible(page);

  // Dividir en el segundo 1.
  await position(page).fill('1:00');
  await position(page).press('Enter');
  await clip(page, 'h264-aac.mp4').click();
  await page.getByRole('button', { name: 'Dividir en el cabezal' }).click();
  await expect(clips(page)).toHaveCount(4);

  // Al doble de velocidad, dos segundos ocupan uno.
  await clips(page)
    .getByRole('button', { name: /de 00:00:01:00 a 00:00:03:00/ })
    .click();
  await openInspector(page);
  await page.getByLabel('Velocidad (%)').fill('5');
  await page.getByLabel('Velocidad (%)').press('Enter');
  await expect(page.getByText('Usa un número entre 10 y 1000.')).toBeVisible();
  await page.getByLabel('Velocidad (%)').fill('200');
  await page.getByLabel('Velocidad (%)').press('Enter');
  await expect(page.getByLabel('Duración')).toHaveValue('00:00:01:00');
  await expectAccessible(page);

  await saved(page);
  await page.reload();
  await openTab(page, 'Timeline');
  await expect(clips(page)).toHaveCount(4);
  await expect(
    clips(page).getByRole('button', { name: /de 00:00:01:00 a 00:00:02:00/ }),
  ).toBeVisible();
});

test('los menús de pista funcionan y respetan el bloqueo', async ({ page }) => {
  await withClips(page, 'naranja.png');
  await page.getByRole('button', { name: 'Añadir pista' }).click();
  await page.getByRole('menuitem', { name: 'Pista de vídeo' }).click();
  const tracks = page.getByRole('list', { name: 'Pistas' }).locator('> li');
  await expect(tracks.first()).toContainText('V2');

  await page.getByRole('button', { name: 'Opciones de la pista V1' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Bloquear' }).click();
  await expect(page.getByRole('img', { name: 'Bloquear' })).toBeVisible();
  await clip(page, 'naranja.png').click();
  await page.keyboard.press('Delete');
  await expect(clips(page)).toHaveCount(1);
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Opciones de la pista V1' }).click();
  await page.getByRole('menuitem', { name: 'Eliminar pista' }).click();
  await expect(clips(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Deshacer: eliminar pista' }).click();
  await expect(clips(page)).toHaveCount(1);
});

test.describe('con ratón', () => {
  test.beforeEach(({ isMobile }) => test.skip(isMobile, 'Interacción de escritorio'));

  test('mover, imán, recortar, cancelar y sustituir', async ({ page }) => {
    await withClips(page, 'h264-aac.mp4', 'naranja.png');
    const image = clip(page, 'naranja.png');

    // 60 px por segundo: tres segundos a la derecha.
    await drag(page, image, 180);
    expect(await range(page, 'naranja.png')).toContain('de 00:00:06:00 a 00:00:11:00');
    // Se queda a 5 px del vídeo: el imán los une.
    await drag(page, image, -175);
    expect(await range(page, 'naranja.png')).toContain('de 00:00:03:00 a 00:00:08:00');
    await page.getByRole('button', { name: 'Imán' }).click();
    await drag(page, image, 12);
    expect(await range(page, 'naranja.png')).toContain('de 00:00:03:05');
    await drag(page, image, -12);

    // Recortar el final y el inicio.
    const imageBox = page.locator('[data-clip-id]').filter({ hasText: 'naranja.png' });
    await drag(page, imageBox.locator('[data-trim="end"]'), -120);
    expect(await range(page, 'naranja.png')).toContain('de 00:00:03:00 a 00:00:06:00');
    await drag(page, imageBox.locator('[data-trim="start"]'), 60);
    expect(await range(page, 'naranja.png')).toContain('de 00:00:04:00 a 00:00:06:00');

    // Escape a mitad del arrastre lo deja como estaba.
    const { x, y } = await box(image);
    await page.mouse.move(x + 40, y + 20);
    await page.mouse.down();
    await page.mouse.move(x + 200, y + 20, { steps: 4 });
    await expect(image).toHaveAttribute('aria-label', /de 00:00:06:/);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect(await range(page, 'naranja.png')).toContain('de 00:00:04:00 a 00:00:06:00');
    await expect(image).toHaveAttribute('aria-pressed', 'true');

    // Encima del vídeo, sustituye esa parte: queda un trozo a cada lado.
    await drag(page, image, -180);
    await expect(clips(page)).toHaveCount(2);
    expect(await range(page, 'naranja.png')).toContain('de 00:00:01:00 a 00:00:03:00');
    expect(await range(page, 'h264-aac.mp4')).toContain('de 00:00:00:00 a 00:00:01:00');
  });

  test('cambiar de pista y mover varios a la vez', async ({ page }) => {
    await withClips(page, 'h264-aac.mp4', 'naranja.png');
    await page.getByRole('button', { name: 'Añadir pista' }).click();
    await page.getByRole('menuitem', { name: 'Pista de vídeo' }).click();
    await drag(page, clip(page, 'naranja.png'), 0, -57);
    expect(await range(page, 'naranja.png')).toContain('pista V2, de 00:00:03:00');
    // Hacia la pista de audio no cabe: se queda en la de vídeo más cercana.
    await drag(page, clip(page, 'naranja.png'), 0, 130);
    expect(await range(page, 'naranja.png')).toContain('pista V1, de 00:00:03:00');

    await page.keyboard.press('Control+a');
    await drag(page, clip(page, 'h264-aac.mp4'), 60);
    expect(await range(page, 'h264-aac.mp4')).toContain('de 00:00:01:00 a 00:00:04:00');
    expect(await range(page, 'naranja.png')).toContain('de 00:00:04:00 a 00:00:09:00');
    await page.keyboard.press('Control+ArrowRight');
    expect(await range(page, 'naranja.png')).toContain('de 00:00:04:01');
    await page.keyboard.press('Control+z');
    await clip(page, 'h264-aac.mp4').click();
    await page.keyboard.press('Shift+Delete');
    expect(await range(page, 'naranja.png')).toContain('de 00:00:01:00');
  });

  test('arrastrar desde la biblioteca, regla y escala', async ({ page }) => {
    await createProject(page, 'Arrastre');
    await importFiles(page, 'h264-aac.mp4', 'tono-silencio.mp3');
    // Hasta que terminan ambos, la biblioteca se recoloca.
    await expect(page.getByRole('button', { name: /^Añadir .* a la timeline/ })).toHaveCount(2);
    const lane = page.locator('[data-track-id]').first();
    const { width } = await box(lane);
    expect(width).toBeGreaterThan(300);
    await page
      .getByRole('button', { name: /^(?!Añadir).*h264-aac/ })
      .dragTo(lane, { targetPosition: { x: 128 + 12 + 120, y: 20 } });
    expect(await range(page, 'h264-aac.mp4')).toContain('pista V1, de 00:00:02:00');
    // Un audio soltado sobre la pista de vídeo va a la de audio.
    await page
      .getByRole('button', { name: /^(?!Añadir).*tono-silencio/ })
      .dragTo(lane, { targetPosition: { x: 128 + 12 + 240, y: 20 } });
    expect(await range(page, 'tono-silencio.mp3')).toContain('pista A1');

    const ruler = await box(page.locator('[data-ruler]'));
    await page.mouse.click(ruler.x + 12 + 180, ruler.y + 10);
    await expect(position(page)).toHaveValue('00:00:03:00');
    await page.keyboard.press('ArrowLeft');
    await expect(position(page)).toHaveValue('00:00:02:24');
    await page.keyboard.press('End');
    await expect(position(page)).toHaveValue('00:00:05:00');

    const before = (await box(clips(page).first())).width;
    await page.getByRole('button', { name: 'Acercar' }).click();
    await expect
      .poll(async () => (await box(clips(page).first())).width / before)
      .toBeCloseTo(1.5, 1);
    await page.getByRole('button', { name: 'Ver todo' }).click();
    const view = await box(page.locator('[data-editor-panel="timeline"]'));
    const last = await box(clip(page, 'h264-aac.mp4'));
    expect(last.x + last.width).toBeLessThan(view.x + view.width);
  });
});

test('con el dedo: seleccionar y después arrastrar', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Interacción táctil');
  await withClips(page, 'naranja.png');
  const target = clip(page, 'naranja.png');
  const client = await page.context().newCDPSession(page);
  const swipe = async (dx: number) => {
    const { x, y } = await box(target);
    const point = (offset: number) => [{ x: x + 60 + offset, y: y + 25 }];
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(0) });
    for (let step = 1; step <= 6; step++) {
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: point((dx * step) / 6),
      });
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await page.locator('[data-editor-panel="timeline"]').click({ position: { x: 300, y: 200 } });
  await expect(target).toHaveAttribute('aria-pressed', 'false');
  await swipe(60);
  expect(await range(page, 'naranja.png')).toContain('de 00:00:00:00'); // Sin seleccionar, no se mueve.
  await target.tap();
  await swipe(60);
  expect(await range(page, 'naranja.png')).toContain('de 00:00:01:00');
});
