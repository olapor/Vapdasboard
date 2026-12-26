import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createProject, expectAccessible, openTab, saved } from './helpers';
import { pixel } from './monitor-helpers';

const add = (page: Page, list: string, name: string) =>
  page.getByRole('list', { name: list }).getByRole('button', { name, exact: true }).click();

const setColor = (page: Page, label: string, color: string) =>
  page.getByLabel(label).evaluate((input: HTMLInputElement, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, color);

test('una forma se añade, cambia de color y se deshace en un paso', async ({ page }) => {
  await createProject(page, 'Formas');
  await openTab(page, 'Elementos');
  await expect(page.getByRole('list', { name: 'Pegatinas' }).locator('svg')).toHaveCount(32);
  await expectAccessible(page);
  await add(page, 'Formas', 'Círculo');
  await expect(page.getByRole('heading', { name: 'Forma seleccionada: Círculo' })).toBeVisible();
  // La entrada empieza sin verse: se mira algo después.
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(() => pixel(page)).toEqual([255, 176, 32]);
  // Alrededor es transparente: se ve el fondo.
  expect(await pixel(page, 0.05, 0.05)).toEqual([0, 0, 0]);

  await setColor(page, 'Color del relleno', '#20c040');
  await expect.poll(() => pixel(page)).toEqual([32, 192, 64]);
  await page.getByRole('button', { name: /^Deshacer/ }).click();
  await expect.poll(() => pixel(page)).toEqual([255, 176, 32]);

  await page.getByRole('checkbox', { name: 'Borde' }).check();
  await expect(page.getByLabel('Grosor del borde').first()).toBeVisible();
  await page.getByLabel('Salida', { exact: true }).selectOption({ label: 'Desaparecer' });
  await expectAccessible(page);

  await saved(page);
  await page.reload();
  await openTab(page, 'Timeline');
  await expect(page.locator('[data-clip-id]')).toHaveCount(1);
  await page.locator('[data-clip-id]').click();
  await openTab(page, 'Elementos');
  await expect(page.getByLabel('Color del borde')).toHaveValue('#ffffff');
});

test('una pegatina va por encima del vídeo y se deshace con su pista', async ({ page }) => {
  await createProject(page, 'Pegatinas');
  await openTab(page, 'Elementos');
  await add(page, 'Pegatinas', 'Corazón rojo');
  await add(page, 'Pegatinas', 'Fuego');
  await openTab(page, 'Timeline');
  await expect(page.locator('[data-clip-id]')).toHaveCount(2);
  await expect(page.getByText('V3', { exact: true })).toBeVisible();
  const undo = page.getByRole('button', { name: /^Deshacer/ });
  await undo.click();
  await undo.click();
  await expect(page.locator('[data-clip-id]')).toHaveCount(0);
  await expect(undo).toHaveAttribute('aria-disabled', 'true');
});
