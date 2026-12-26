import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createProject, expectAccessible, fixture, openTab, saved } from './helpers';

const clips = (page: Page) => page.locator('[data-clip-id]');

/** Los que siguen esperando un archivo. */
const slots = (page: Page) =>
  page.getByRole('region', { name: 'Huecos de la plantilla' }).getByRole('listitem');

async function fromTemplate(page: Page, template: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Nuevo proyecto' }).click();
  await page.getByRole('radio', { name: template }).check({ force: true });
  await expect(page.getByRole('radio', { name: 'Horizontal HD' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Crear proyecto' }).click();
  await expect(page).toHaveURL(/\/editor\//);
}

test('una plantilla se abre montada y sus huecos se rellenan de una vez', async ({ page }) => {
  test.setTimeout(45_000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Nuevo proyecto' }).click();
  await expect(page.getByRole('radio', { name: 'En blanco' })).toBeChecked();
  await expectAccessible(page);
  await fromTemplate(page, 'Para redes');
  await expect(slots(page)).toHaveCount(5);
  await expectAccessible(page);

  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Elegir mis archivos' }).click();
  await (await chooser).setFiles([fixture('h264-aac.mp4'), fixture('foto.jpg')]);
  await expect(slots(page)).toHaveCount(3);
  // El primer plano dura cuatro segundos y el vídeo, tres.
  await expect(page.getByText('h264-aac.mp4 dura menos que su sitio')).toBeVisible();

  const one = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /^Elegir archivo para Hueco 3/ }).click();
  await (await one).setFiles(fixture('naranja.png'));
  await expect(slots(page)).toHaveCount(2);

  await openTab(page, 'Timeline');
  // Cinco planos, cinco títulos, dos pegatinas y la música.
  await expect(clips(page)).toHaveCount(13);
  await expect(page.locator('[data-transition="slide-up"]')).toHaveCount(2);
  await saved(page);
  await page.reload();
  await openTab(page, 'Medios');
  await expect(slots(page)).toHaveCount(2);
});

test('todas las plantillas se pueden crear', async ({ page }) => {
  test.setTimeout(60_000);
  for (const [name, count] of [
    ['Promoción', 4],
    ['Vlog', 5],
    ['Antes y después', 2],
    ['Top 3', 4],
  ] as const) {
    await fromTemplate(page, name);
    await expect(slots(page)).toHaveCount(count);
  }
});

test('reemplazar el archivo de un clip conserva su sitio y su filtro', async ({ page }) => {
  await fromTemplate(page, 'Vlog');
  await openTab(page, 'Timeline');
  await clips(page).filter({ hasText: 'Hueco 2' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Más acciones' }).click();
  await page.getByRole('menuitem', { name: 'Reemplazar archivo' }).click();
  await (await chooser).setFiles(fixture('naranja.png'));
  await expect(clips(page).filter({ hasText: 'naranja.png' })).toBeVisible();
  await expect(clips(page).filter({ hasText: 'Hueco 2' })).toHaveCount(0);
  await openTab(page, 'Filtros');
  await expect(
    page.getByRole('list', { name: 'Filtros' }).getByRole('button', { name: 'Cálido' }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('el ejemplo se puede abrir aunque ya haya proyectos', async ({ page }) => {
  await createProject(page, 'Otro');
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Otro', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Probar con un ejemplo' }).click();
  await expect(page.getByLabel('Nombre del proyecto')).toHaveValue('Proyecto de ejemplo');
});
