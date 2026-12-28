import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createProject, expectAccessible, importFiles, openTab } from './helpers';

const clips = (page: Page) => page.locator('[data-clip-id]');

test('se escucha un sonido cada vez y se añade en el cabezal', async ({ page }) => {
  await createProject(page, 'Sonidos');
  await openTab(page, 'Audio');
  await expect(page.getByRole('list', { name: 'Música' }).getByRole('listitem')).toHaveCount(5);
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Escuchar Verano' }).click();
  await expect(page.getByRole('button', { name: 'Parar Verano' })).toBeVisible();
  await page.getByRole('button', { name: 'Escuchar Relax' }).click();
  await expect(page.getByRole('button', { name: 'Parar Relax' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Escuchar Verano' })).toBeVisible();
  await page.getByRole('button', { name: 'Parar Relax' }).click();
  // Uno corto termina solo.
  await page.getByRole('button', { name: 'Escuchar Pop' }).click();
  await expect(page.getByRole('button', { name: 'Escuchar Pop' })).toBeVisible();

  await page.getByRole('button', { name: 'Añadir Golpe' }).click();
  await openTab(page, 'Timeline');
  await expect(clips(page)).toHaveCount(1);
  await openTab(page, 'Audio');
  await page.getByRole('button', { name: 'Añadir Campana' }).click();
  await openTab(page, 'Timeline');
  await expect(clips(page)).toHaveCount(2);
  await expect(page.getByText('A2', { exact: true })).toBeVisible();
  const undo = page.getByRole('button', { name: /^Deshacer/ });
  await undo.click();
  await undo.click();
  await expect(undo).toHaveAttribute('aria-disabled', 'true');
});

test('la música termina con el vídeo', async ({ page }) => {
  await createProject(page, 'Música');
  await importFiles(page, 'naranja.png');
  await page.getByRole('button', { name: 'Añadir naranja.png a la timeline' }).click();
  await openTab(page, 'Audio');
  await page.getByRole('button', { name: 'Añadir Impulso' }).click();
  await openTab(page, 'Timeline');
  await expect(
    page.getByRole('button', { name: 'Impulso.mp3, pista A1, de 00:00:00:00 a 00:00:05:00' }),
  ).toBeVisible();
});

test('si un sonido no llega, se explica', async ({ page }) => {
  await createProject(page, 'Sin sonido');
  await page.route('**/sonidos/**', (route) => route.abort());
  await openTab(page, 'Audio');
  await page.getByRole('button', { name: 'Añadir Pop' }).click();
  await expect(page.getByText('No se ha podido descargar ese sonido')).toBeVisible();
});
