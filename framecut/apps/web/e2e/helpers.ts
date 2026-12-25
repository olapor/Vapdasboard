import AxeBuilder from '@axe-core/playwright';
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export async function createProject(page: Page, name: string, format = 'Horizontal HD') {
  await page.goto('/');
  await page.getByRole('button', { name: 'Nuevo proyecto' }).click();
  await page.getByRole('textbox', { name: 'Nombre' }).fill(name);
  await page.getByRole('radio', { name: format }).check({ force: true });
  await page.getByRole('button', { name: 'Crear proyecto' }).click();
  await expect(page).toHaveURL(/\/editor\//);
  await expect(page.getByLabel('Nombre del proyecto')).toHaveValue(name);
}

/** El inspector está siempre a la vista en escritorio; en el resto, tras una pestaña. */
export async function openInspector(page: Page) {
  await expect(page.getByLabel('Nombre del proyecto')).toBeVisible();
  const tab = page.getByRole('tab', { name: 'Inspector' });
  if (await tab.isVisible()) await tab.click();
}

export const saved = (page: Page) => expect(page.getByRole('status')).toHaveText('Guardado');

export async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`)).toEqual([]);
}
