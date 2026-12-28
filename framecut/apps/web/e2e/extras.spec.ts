import { expect, test } from '@playwright/test';
import {
  choose,
  chosen,
  createProject,
  expectAccessible,
  fixture,
  openTab,
  saved,
} from './helpers';

test('los marcadores se ponen, se recorren y se guardan', async ({ page, isMobile }) => {
  await createProject(page, 'Marcas');
  await openTab(page, 'Timeline');
  const position = page.getByLabel('Posición del cabezal');
  const markers = page.locator('[data-marker]');
  const mark = async (name: string) => {
    await page.getByRole('button', { name: 'Añadir pista o texto' }).click();
    await page.getByRole('menuitem', { name }).click();
  };
  await position.fill('00:00:02:00');
  await position.press('Enter');
  await mark('Marcador en el cabezal');
  await expect(markers).toHaveCount(1);
  await position.fill('00:00:05:00');
  await position.press('Enter');
  await mark('Marcador en el cabezal');
  await expect(markers).toHaveCount(2);
  if (!isMobile) {
    await page.locator('[data-editor-panel="timeline"]').focus();
    await page.keyboard.press('Shift+M');
    await expect(position).toHaveValue('00:00:02:00');
    await page.keyboard.press('m');
    await expect(markers).toHaveCount(1);
  }
  const left = await markers.count();
  await saved(page);
  await page.reload();
  await openTab(page, 'Timeline');
  await expect(markers).toHaveCount(left);
});

test('una foto se acerca despacio con un toque y vuelve a quedarse quieta', async ({ page }) => {
  await createProject(page, 'Foto');
  await page.locator('input[type="file"]').first().setInputFiles(fixture('foto.jpg'));
  await page.getByRole('button', { name: 'Añadir foto.jpg a la timeline' }).click();
  await openTab(page, 'Timeline');
  await page.locator('[data-clip-id]').click();
  await openTab(page, 'Efectos');
  const zoom = chosen(page, 'Zoom lento');
  await expect(zoom).toHaveText('Quieto');
  await choose(page, 'Zoom lento', 'Alejar');
  await expect(zoom).toHaveText('Alejar');
  await choose(page, 'Zoom lento', 'Acercar');
  await expect(zoom).toHaveText('Acercar');
  await expectAccessible(page);
  await choose(page, 'Zoom lento', 'Quieto');
  await expect(zoom).toHaveText('Quieto');
  await page.getByRole('button', { name: /^Deshacer/ }).click();
  await expect(zoom).toHaveText('Acercar');
});

test('un montaje horizontal se adapta a vertical de una vez', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Probar con un ejemplo' }).click();
  await expect(page).toHaveURL(/\/editor\//);
  const canvas = page.locator('[data-editor-panel="monitor"] canvas').first();
  const ratio = async () => {
    const box = await canvas.boundingBox();
    return box ? box.width / box.height : 0;
  };
  await expect.poll(ratio).toBeCloseTo(16 / 9, 1);
  await page.getByRole('button', { name: 'Opciones del monitor' }).click();
  await page.getByRole('menuitem', { name: 'Adaptar el montaje a 9:16' }).click();
  await expect.poll(ratio).toBeCloseTo(9 / 16, 1);
  await page.getByRole('button', { name: /^Deshacer/ }).click();
  await expect.poll(ratio).toBeCloseTo(16 / 9, 1);
});
