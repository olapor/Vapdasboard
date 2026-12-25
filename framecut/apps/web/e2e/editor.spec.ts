import { expect, test } from '@playwright/test';
import { createProject, expectAccessible, openInspector, saved } from './helpers';

test('los ajustes se aplican, se deshacen, se rehacen y se guardan', async ({ page }) => {
  await createProject(page, 'Ajustes');
  await openInspector(page);
  await expectAccessible(page);

  await page.getByLabel('Formato').selectOption({ label: 'Cuadrado (1:1)' });
  await expect(page.getByLabel('Ancho (px)')).toHaveValue('1080');
  await expect(page.getByRole('img', { name: /1080 por 1080/ })).toBeVisible();

  await page.getByLabel('Fotogramas por segundo').selectOption({ label: '29,97 fps' });
  await page.getByRole('button', { name: /^Deshacer/ }).click();
  await expect(page.getByLabel('Fotogramas por segundo')).toHaveValue('25/1');
  await page.getByRole('button', { name: /^Rehacer/ }).click();
  await expect(page.getByLabel('Fotogramas por segundo')).toHaveValue('30000/1001');

  await saved(page);
  await page.reload();
  await openInspector(page);
  await expect(page.getByLabel('Formato')).toHaveValue('cuadrado');
  await expect(page.getByLabel('Fotogramas por segundo')).toHaveValue('30000/1001');
});

test('rechaza dimensiones que H.264 no admite', async ({ page }) => {
  await createProject(page, 'Dimensiones');
  await openInspector(page);
  const width = page.getByLabel('Ancho (px)');
  await width.fill('1921');
  await width.press('Enter');
  await expect(width).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Usa un número par')).toBeVisible();
  await width.press('Escape');
  await expect(width).toHaveValue('1920');
  await width.fill('2048');
  await width.press('Enter');
  await expect(page.getByLabel('Formato')).toHaveValue('custom');
});

test('elegir un color es un solo paso del historial', async ({ page }) => {
  await createProject(page, 'Color');
  await openInspector(page);
  const color = page.getByLabel('Color de fondo');
  const pick = (values: string[]) =>
    color.evaluate((input: HTMLInputElement, values) => {
      for (const value of values) {
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, values);
  await pick(['#111111', '#222222', '#ff0000']);
  await pick(['#00aa00', '#00ff00']);
  const undo = page.getByRole('button', { name: /^Deshacer/ });
  await expect(color).toHaveValue('#00ff00');
  await undo.click();
  await expect(color).toHaveValue('#ff0000');
  await undo.click();
  await expect(color).toHaveValue('#000000');
  await expect(undo).toHaveAttribute('aria-disabled', 'true');
});

test('salir justo después de editar no pierde el cambio', async ({ page }) => {
  await createProject(page, 'Antes');
  await page.getByLabel('Nombre del proyecto').fill('Después');
  await page.getByRole('link', { name: 'Volver a Proyectos' }).click();
  await expect(page.getByRole('link', { name: 'Después', exact: true })).toBeVisible();
});

test('dos pestañas: avisa del conflicto y no sobrescribe', async ({ page, context }) => {
  await createProject(page, 'Compartido');
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByLabel('Nombre del proyecto').fill('Cambio de la otra');
  await other.getByLabel('Nombre del proyecto').press('Enter');
  await saved(other);

  await page.getByLabel('Nombre del proyecto').fill('Cambio de esta');
  await page.getByLabel('Nombre del proyecto').press('Enter');
  await expect(page.getByText('cambió o se eliminó en otra pestaña')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Cargar la versión guardada' }).click();
  await expect(page.getByLabel('Nombre del proyecto')).toHaveValue('Cambio de la otra');
});

test('la interfaz no desborda la pantalla', async ({ page }) => {
  await createProject(page, 'x'.repeat(120));
  for (const path of [page.url(), '/']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeAttached();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  }
});

test.describe('escritorio', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'escritorio'));

  const panel = (id: string) => `[data-editor-panel="${id}"]`;

  test('ocultar, redimensionar y restablecer paneles', async ({ page }) => {
    await createProject(page, 'Paneles');
    const width = async () => (await page.locator(panel('media')).boundingBox())?.width ?? 0;
    const initial = await width();

    const handle = page.getByRole('separator', { name: 'Cambiar ancho de Medios' });
    await handle.focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(width).toBeGreaterThan(initial);
    const resized = await width();

    await page.keyboard.press('Alt+3');
    await expect(page.locator(panel('timeline'))).toBeHidden();
    await page.reload();
    await expect(page.locator(panel('media'))).toBeVisible();
    await expect(page.locator(panel('timeline'))).toBeHidden();
    await expect.poll(async () => Math.abs((await width()) - resized)).toBeLessThan(3);

    await page.getByRole('button', { name: 'Paneles' }).click();
    await expectAccessible(page);
    await page.getByRole('menuitem', { name: 'Restablecer distribución' }).click();
    await expect(page.locator(panel('timeline'))).toBeVisible();
    await expect.poll(async () => Math.abs((await width()) - initial)).toBeLessThan(3);
  });

  test('uso completo con teclado', async ({ page }) => {
    await createProject(page, 'Teclado');
    const name = page.getByLabel('Nombre del proyecto');
    await name.fill('Con teclado');
    await name.press('Enter');
    for (const id of ['media', 'monitor', 'inspector', 'timeline', 'media']) {
      await page.keyboard.press('F6');
      await expect(page.locator(panel(id))).toBeFocused();
    }
    await page.keyboard.press('Shift+F6');
    await expect(page.locator(panel('timeline'))).toBeFocused();

    await page.keyboard.press('Control+z');
    await expect(name).toHaveValue('Teclado');
    await page.keyboard.press('Control+Shift+z');
    await expect(name).toHaveValue('Con teclado');

    await page.keyboard.press('Alt+3');
    await expect(page.locator(panel('monitor'))).toBeFocused();

    await page.keyboard.press('F1');
    await expect(page.getByRole('dialog', { name: 'Atajos de teclado' })).toBeVisible();
    await expectAccessible(page);
    await page.keyboard.press('Control+z');
    await expect(name).toHaveValue('Con teclado');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  test('Ctrl+Z dentro de un campo deshace texto, no el proyecto', async ({ page }) => {
    await createProject(page, 'Campo');
    await page.getByLabel('Formato').selectOption({ label: 'Cuadrado (1:1)' });
    await page.getByLabel('Nombre del proyecto').pressSequentially('abc');
    await page.keyboard.press('Control+z');
    await expect(page.getByLabel('Formato')).toHaveValue('cuadrado');
  });
});

test('móvil: las pestañas cambian de panel', async ({ page }, info) => {
  test.skip(info.project.name !== 'movil');
  await createProject(page, 'Móvil');
  await expect(page.locator('[data-editor-panel="monitor"]')).toBeVisible();
  for (const [tab, id] of [
    ['Timeline', 'timeline'],
    ['Inspector', 'inspector'],
    ['Medios', 'media'],
  ] as const) {
    await page.getByRole('tab', { name: tab }).tap();
    await expect(page.locator(`[data-editor-panel="${id}"]`)).toBeVisible();
    await expectAccessible(page);
  }
  await page.setViewportSize({ width: 860, height: 390 });
  await expect(page.locator('[data-editor-panel="monitor"]')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('tab', { name: 'Timeline' })).toBeInViewport({ ratio: 1 });
});
