import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { deleteStoredMedia, expectAccessible, saved } from './helpers';
import { control, monitor, seek, withClips } from './monitor-helpers';

const openMenu = (page: Page) => control(page, 'Opciones del monitor').click();
const framing = (page: Page, name: string) => page.locator(`[data-framing="${name}"]`);

test('zonas seguras y rejilla, que se recuerdan', async ({ page }) => {
  await withClips(page, 'rgb.mp4');
  await openMenu(page);
  await page.getByRole('menuitemcheckbox', { name: 'Zonas seguras' }).click();
  await openMenu(page);
  await page.getByRole('menuitemcheckbox', { name: 'Rejilla de tercios' }).click();
  const image = (await monitor(page).locator('canvas').boundingBox())!;
  const title = (await framing(page, 'title').boundingBox())!;
  expect(title.width / image.width).toBeCloseTo(0.9, 1);
  expect(title.height / image.height).toBeCloseTo(0.9, 1);
  await expect(framing(page, 'grid')).toHaveCount(2);
  await page.reload();
  await expect(framing(page, 'action')).toBeVisible();
  await openMenu(page);
  await page.getByRole('menuitemcheckbox', { name: 'Zonas seguras' }).click();
  await expect(framing(page, 'action')).toHaveCount(0);
});

test('pantalla completa llena la ventana y deja lo de detrás fuera de alcance', async ({
  page,
}) => {
  await withClips(page, 'rgb.mp4');
  const before = (await monitor(page).locator('canvas').boundingBox())!;
  await control(page, 'Pantalla completa').click();
  const leave = control(page, 'Salir de pantalla completa');
  await expect(leave).toBeVisible();
  const view = page.viewportSize()!;
  await expect
    .poll(async () => (await monitor(page).boundingBox())!.height)
    .toBeGreaterThanOrEqual(view.height);
  const after = (await monitor(page).locator('canvas').boundingBox())!;
  expect(after.width).toBeGreaterThanOrEqual(before.width);
  const behind = () =>
    page.getByLabel('Nombre del proyecto').evaluate((field) => !!field.closest('[inert]'));
  expect(await behind()).toBe(true);
  await expectAccessible(page);
  // Los menús se siguen viendo, y Escape cierra primero el menú.
  await openMenu(page);
  await expect(page.getByRole('menuitem', { name: 'Guardar este fotograma' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(leave).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(leave).toHaveCount(0);
  expect(await behind()).toBe(false);
});

test('guarda el fotograma a tamaño completo, sin las ayudas de encuadre', async ({ page }) => {
  await withClips(page, 'rgb.mp4');
  await openMenu(page);
  await page.getByRole('menuitemcheckbox', { name: 'Rejilla de tercios' }).click();
  await seek(page, '1:10');
  const downloading = page.waitForEvent('download');
  await openMenu(page);
  await page.getByRole('menuitem', { name: 'Guardar este fotograma' }).click();
  const file = await downloading;
  expect(file.suggestedFilename()).toBe('Monitor 00-00-01-10.png');
  const bytes = await readFile(await file.path());
  const picture = await page.evaluate(async (base64) => {
    const blob = await (await fetch(`data:image/png;base64,${base64}`)).blob();
    const bitmap = await createImageBitmap(blob);
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    // Justo sobre una línea de la rejilla.
    return [bitmap.width, bitmap.height, ...context.getImageData(640, 360, 1, 1).data];
  }, bytes.toString('base64'));
  expect(picture.slice(0, 2)).toEqual([1920, 1080]);
  expect(picture[2]).toBeLessThan(60);
  expect(picture[3]).toBeGreaterThan(200);

  await saved(page);
  await deleteStoredMedia(page, 'rgb.mp4');
  await page.reload();
  await openMenu(page);
  await page.getByRole('menuitem', { name: 'Guardar este fotograma' }).click();
  await expect(monitor(page).getByRole('status')).toContainText('No se ha podido guardar');
});
