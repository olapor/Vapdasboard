import { expect, test } from '@playwright/test';
import { expectAccessible } from './helpers';

test.describe('navegador en inglés', () => {
  test.use({ locale: 'en-US' });

  test('sale en inglés, y se puede cambiar a español y conservarlo', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Projects · FRAMECUT');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.getByRole('button', { name: 'New project' }).click();
    await page.getByRole('button', { name: 'Create project' }).click();
    await expect(page.getByLabel('Project name')).toHaveValue('Untitled project');
    await expect(page.locator('header').getByRole('status')).toHaveText('Saved');
    await expectAccessible(page);

    await page.getByRole('link', { name: 'Back to Projects' }).click();
    await page.getByLabel('Language').filter({ visible: true }).selectOption('es');
    await expect(page.getByRole('heading', { name: 'Proyectos', exact: true })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await page.reload();
    await expect(page).toHaveTitle('Proyectos · FRAMECUT');
  });
});
