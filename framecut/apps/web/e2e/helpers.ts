import AxeBuilder from '@axe-core/playwright';
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export async function createProject(page: Page, name: string, format = 'Horizontal HD') {
  // Con «Todo», cada prueba tiene a mano cualquier ajuste sin cambiar de pestaña.
  await page.addInitScript(() => {
    const state = { basic: 'all', text: 'all', audio: 'all' };
    localStorage.setItem('framecut-inspector', JSON.stringify({ state, version: 0 }));
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Nuevo proyecto' }).click();
  await page.getByRole('textbox', { name: 'Nombre' }).fill(name);
  await page.getByRole('radio', { name: format }).check({ force: true });
  await page.getByRole('button', { name: 'Crear proyecto' }).click();
  await expect(page).toHaveURL(/\/editor\//);
  await expect(page.getByLabel('Nombre del proyecto')).toHaveValue(name);
}

/** En escritorio todos los paneles están a la vista; en el resto, algunos van tras una pestaña. */
export async function openTab(page: Page, name: string) {
  await expect(page.getByLabel('Nombre del proyecto')).toBeVisible();
  const tab = page.getByRole('tab', { name });
  if (await tab.isVisible()) await tab.click();
}

export const openInspector = (page: Page) => openTab(page, 'Editar');

/** Una de las opciones que se eligen con botones. */
export const choose = (page: Page, label: string, option: string) =>
  page
    .getByRole('group', { name: label, exact: true })
    .getByRole('button', { name: option, exact: true })
    .click();

/** La que está elegida. */
export const chosen = (page: Page, label: string) =>
  page.getByRole('group', { name: label, exact: true }).locator('button[aria-pressed="true"]');

/** Añade un título en el cabezal desde el catálogo de textos. */
export async function addTitle(page: Page) {
  await openTab(page, 'Texto');
  await page
    .getByRole('list', { name: 'Texto' })
    .getByRole('button', { name: 'Título', exact: true })
    .click();
}

export const fixture = (name: string) => `${import.meta.dirname}/fixtures/${name}`;

export const importFiles = (page: Page, ...names: string[]) =>
  page.locator('input[type="file"]').setInputFiles(names.map(fixture));

export const saved = (page: Page) =>
  expect(page.getByRole('banner').getByRole('status')).toHaveText('Guardado');

export async function expectAccessible(page: Page) {
  // Mientras la pantalla de carga se desvanece, su texto no contrasta con nada.
  await expect(page.locator('.splash')).toHaveCount(0);
  // Nada debe ensanchar la página: en un teléfono, los controles quedarían fuera de la vista.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`)).toEqual([]);
}

/** Quita un archivo del almacén del navegador sin tocar el proyecto, como haría una limpieza. */
export const deleteStoredMedia = (page: Page, name: string) =>
  page.evaluate(
    (wanted) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('framecut');
        open.onerror = () => reject(open.error ?? new Error());
        open.onsuccess = () => {
          const tx = open.result.transaction(['media', 'documents'], 'readwrite');
          const documents = tx.objectStore('documents').getAll();
          documents.onsuccess = () => {
            const [record] = documents.result as [
              { document: { assets: Record<string, { name: string }> } },
            ];
            for (const [id, asset] of Object.entries(record.document.assets)) {
              if (asset.name === wanted) tx.objectStore('media').delete(id);
            }
          };
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
    name,
  );
