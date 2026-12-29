import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { expectAccessible, createProject, openTab } from './helpers';
import { pixel, withClips } from './monitor-helpers';

const list = (page: Page, name: string) => page.getByRole('list', { name, exact: true });
const tile = (page: Page, category: string, name: string) =>
  list(page, category).getByRole('button', { name, exact: true });

test('cada categoría dice qué hacer cuando no hay nada elegido', async ({ page }) => {
  await createProject(page, 'Vacío');
  for (const [name, hint] of [
    ['Texto', 'Toca un estilo'],
    ['Efectos', 'Toca un clip'],
    ['Transiciones', 'Pon dos clips seguidos'],
    ['Filtros', 'Toca un clip'],
  ] as const) {
    await openTab(page, name);
    await expect(page.getByText(hint)).toBeVisible();
    await expectAccessible(page);
  }
  // Sin destino no hacen nada, y se anuncia.
  await expect(tile(page, 'Filtros', 'Noir')).toHaveAttribute('aria-disabled', 'true');
});

test('filtros y efectos se aplican con un toque al clip del cabezal', async ({ page }) => {
  await withClips(page, 'naranja.png');
  await page.keyboard.press('Escape');
  await openTab(page, 'Filtros');
  const mono = tile(page, 'Filtros', 'Blanco y negro');
  await expect(mono.locator('img')).toBeVisible();
  await expect(page.getByText('Se aplica a naranja.png')).toBeVisible();
  await mono.click();
  await expect(mono).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(async () => {
      const [r, g, b] = await pixel(page);
      return Math.max(r, g, b) - Math.min(r, g, b);
    })
    .toBeLessThan(6);
  await tile(page, 'Filtros', 'Original').click();

  await openTab(page, 'Efectos');
  const blur = tile(page, 'Efectos', 'Desenfoque');
  await expect(blur.locator('img')).toBeVisible();
  await blur.click();
  await expect(blur).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('slider', { name: 'Desenfoque' }).first().fill('80');
  await expectAccessible(page);
  await blur.click();
  await expect(blur).toHaveAttribute('aria-pressed', 'false');
});

test('las transiciones van al corte más cercano y se llevan a todos', async ({ page }) => {
  await withClips(page, 'naranja.png', 'foto.jpg', 'h264-aac.mp4');
  await openTab(page, 'Transiciones');
  const circle = tile(page, 'Transiciones', 'Círculo');
  await expect(circle.locator('.film-strip')).toBeVisible();
  await circle.click();
  await expect(circle).toHaveAttribute('aria-pressed', 'true');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'En todos los cortes' }).click();
  await openTab(page, 'Timeline');
  await expect(page.locator('[data-transition="circle"]')).toHaveCount(2);
  await page.getByRole('button', { name: /^Deshacer/ }).click();
  await expect(page.locator('[data-transition="circle"]')).toHaveCount(1);
});

test('un filtro se puede arrastrar hasta un clip, y un texto hasta un instante', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'escritorio', 'En táctil se toca');
  await withClips(page, 'naranja.png');
  await openTab(page, 'Filtros');
  await tile(page, 'Filtros', 'Noir').dragTo(page.locator('[data-clip-id]').first());
  await expect(tile(page, 'Filtros', 'Noir')).toHaveAttribute('aria-pressed', 'true');
  await openTab(page, 'Texto');
  await tile(page, 'Texto', 'Neón').dragTo(page.locator('[data-ruler]'), {
    targetPosition: { x: 200, y: 10 },
  });
  await expect(page.locator('[data-clip-id]')).toHaveCount(2);
});

test('un LUT propio se importa, se gradúa y se quita', async ({ page }) => {
  await withClips(page, 'naranja.png');
  await page.keyboard.press('Escape');
  await openTab(page, 'Filtros');
  const before = await pixel(page);
  const upload = (text: string) =>
    page.getByLabel('Importar un LUT (.cube)').setInputFiles({
      ...{ name: 'Invertido.cube', mimeType: 'text/plain', buffer: Buffer.from(text) },
    });
  await upload('LUT_1D_SIZE 2\n0 0 0\n1 1 1');
  await expect(page.getByText('Ese LUT es de una dimensión')).toBeVisible();
  const corners = Array.from(
    { length: 8 },
    (_, i) => `${1 - (i & 1)} ${1 - ((i >> 1) & 1)} ${1 - (i >> 2)}`,
  );
  await upload(`LUT_3D_SIZE 2\n${corners.join('\n')}`);
  await expect(page.getByText('Ese LUT es de una dimensión')).toHaveCount(0);
  const use = page.getByRole('button', { name: 'Poner el LUT Invertido' });
  await expect(use).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(async () => Math.abs((await pixel(page))[0] - (255 - before[0])))
    .toBeLessThan(4);
  await expectAccessible(page);
  await page.getByRole('slider', { name: 'Intensidad' }).fill('0');
  await expect.poll(async () => Math.abs((await pixel(page))[0] - before[0])).toBeLessThan(4);
  await page.getByRole('button', { name: 'Borrar el LUT Invertido del proyecto' }).click();
  await expect(use).toHaveCount(0);
});
