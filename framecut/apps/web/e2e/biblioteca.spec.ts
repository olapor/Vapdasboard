import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createProject, expectAccessible, importFiles, openInspector, openTab } from './helpers';

const files = (page: Page) =>
  page.getByRole('list', { name: 'Archivos del proyecto' }).getByRole('listitem');
const arrange = async (page: Page, option: string) => {
  await page.getByRole('button', { name: /^Filtrar y ordenar/ }).click();
  await page.getByRole('menuitemradio', { name: option }).click();
};

test('busca, filtra, ordena, renombra y marca lo que ya se usa', async ({ page }) => {
  await createProject(page, 'Biblioteca');
  await openTab(page, 'Medios');
  await importFiles(page, 'foto.jpg', 'tono-silencio.mp3', 'rgb.mp4', 'naranja.png');
  await expect(files(page)).toHaveCount(4);
  await expect(files(page).getByText('En la timeline')).toHaveCount(0);

  const search = page.getByRole('searchbox', { name: 'Buscar en Medios' });
  await search.fill('TONO');
  await expect(files(page)).toHaveCount(1);
  await search.fill('nada');
  await expect(page.getByText('Ningún archivo coincide.')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Borrar la búsqueda' }).click();

  await arrange(page, 'Imágenes');
  await expect(files(page)).toHaveCount(2);
  await arrange(page, 'Todo');
  await arrange(page, 'Nombre');
  await expect(files(page).nth(0)).toContainText('foto.jpg');
  await expect(files(page).nth(3)).toContainText('tono-silencio.mp3');
  await arrange(page, 'Duración, de más a menos');
  await expect(files(page).nth(0)).toContainText('rgb.mp4');

  await page.getByRole('button', { name: 'Añadir foto.jpg a la timeline' }).click();
  await expect(files(page).filter({ hasText: 'foto.jpg' })).toContainText('En la timeline');
  await arrange(page, 'Sin usar en la timeline');
  await expect(files(page)).toHaveCount(3);
  await arrange(page, 'Todo');

  await files(page).filter({ hasText: 'foto.jpg' }).getByText('foto.jpg').click();
  await openInspector(page);
  const name = page.locator('[data-editor-panel="inspector"]').getByLabel('Nombre');
  await name.fill('Portada');
  await name.press('Enter');
  await expect(page.getByRole('heading', { name: 'Portada' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Deshacer/ })).toHaveAccessibleName(
    'Deshacer: cambiar nombre de medio',
  );
  await name.fill('  ');
  await name.press('Enter');
  await expect(page.getByText('El nombre no puede quedar vacío.')).toBeVisible();
  await name.press('Escape');
  await openTab(page, 'Medios');
  await expect(files(page).filter({ hasText: 'Portada' })).toHaveCount(1);
  await page.reload();
  await openTab(page, 'Medios');
  await expect(files(page).filter({ hasText: 'Portada' })).toContainText('En la timeline');
});
