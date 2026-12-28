import { expect, test } from '@playwright/test';
import { expectAccessible, openTab, saved } from './helpers';

test('el proyecto de ejemplo se abre montado y se puede editar', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Probar con un ejemplo' }).click();
  await expect(page).toHaveURL(/\/editor\//, { timeout: 15_000 });
  await expect(page.getByLabel('Nombre del proyecto')).toHaveValue('Proyecto de ejemplo');
  await openTab(page, 'Timeline');
  await expect(page.locator('[data-clip-id]')).toHaveCount(9);
  await expectAccessible(page);
  await page.getByLabel('Nombre del proyecto').fill('Mío');
  await page.getByLabel('Nombre del proyecto').press('Enter');
  await saved(page);
});
