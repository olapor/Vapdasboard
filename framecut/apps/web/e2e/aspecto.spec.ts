import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { expectAccessible, openInspector, openTab, saved } from './helpers';
import { withClips } from './monitor-helpers';

const section = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

/** Algunas secciones empiezan plegadas. */
async function open(page: Page, name: string) {
  const toggle = section(page, name).getByRole('button', { name, exact: true });
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
}

const undo = (page: Page) => page.getByRole('button', { name: /^Deshacer/ });

test('encuadre, fusión, croma, filtros y curvas desde el inspector', async ({ page }) => {
  test.setTimeout(60_000);
  await withClips(page, 'h264-aac.mp4');
  await openTab(page, 'Timeline');
  await page.locator('[data-clip-id]').first().click();
  await openInspector(page);

  await open(page, 'Encuadre');
  await page.getByRole('button', { name: 'Rellenar', exact: true }).click();
  await page.getByRole('button', { name: 'Voltear en horizontal' }).click();
  await expect(page.getByRole('button', { name: 'Voltear en horizontal' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const crop = page.getByRole('textbox', { name: 'Recorte izquierdo (%)' });
  await crop.fill('40');
  await crop.press('Enter');
  await page.getByLabel('Modo de fusión').selectOption({ label: 'Trama' });
  await expect(undo(page)).toHaveAccessibleName('Deshacer: cambiar fusión');

  await open(page, 'Croma');
  await page.getByRole('checkbox', { name: 'Quitar un color de fondo' }).check();
  await expect(page.getByLabel('Color que se quita')).toHaveValue(/^#[0-9a-f]{6}$/);

  // Las miniaturas son la imagen del clip con cada filtro, no dibujos: todas distintas.
  const filters = section(page, 'Filtros');
  await expect(filters.locator('img')).toHaveCount(13);
  const pictures = await filters
    .locator('img')
    .evaluateAll((images) => images.map((image) => (image as HTMLImageElement).src));
  expect(new Set(pictures).size).toBe(13);
  await filters.getByRole('button', { name: 'Noir' }).click();
  await expect(filters.getByRole('button', { name: 'Noir' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('textbox', { name: 'Blanco y negro' })).toHaveValue('100');

  await open(page, 'Curvas');
  const points = section(page, 'Curvas').getByRole('slider');
  await expect(points).toHaveCount(2);
  await points.first().focus();
  await page.keyboard.press('Enter');
  await expect(points).toHaveCount(3);
  await points.nth(1).focus();
  await page.keyboard.press('Shift+ArrowUp');
  await expect(points.nth(1)).toHaveAttribute('aria-valuenow', '55');
  await page.keyboard.press('Delete');
  await expect(points).toHaveCount(2);
  // Lo mismo con el puntero: pulsar fuera de los puntos añade uno.
  const box = await section(page, 'Curvas').locator('svg[viewBox="0 0 200 200"]').boundingBox();
  if (!box) throw new Error('Sin curva');
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.25);
  await expect(points).toHaveCount(3);
  await expectAccessible(page);

  await saved(page);
  await page.reload();
  await openTab(page, 'Timeline');
  await page.locator('[data-clip-id]').first().click();
  await openInspector(page);
  await expect(page.getByLabel('Modo de fusión')).toHaveValue('screen');
  await open(page, 'Encuadre');
  await expect(page.getByRole('textbox', { name: 'Recorte izquierdo (%)' })).toHaveValue('40');
  await expect(page.getByRole('button', { name: 'Rellenar', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('las plantillas de título crean textos con estilo y animación', async ({ page }) => {
  test.setTimeout(60_000);
  await withClips(page, 'naranja.png');
  await openTab(page, 'Medios');
  await page.getByRole('button', { name: 'Plantillas' }).click();
  await expect(page.getByRole('dialog').locator('canvas')).toHaveCount(12);
  await expectAccessible(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Cómic' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await openInspector(page);
  await expect(page.getByLabel('Tipo de letra')).toHaveValue('bangers');
  await expect(page.getByLabel('Entrada', { exact: true })).toHaveValue('scale');
  await page.getByLabel('Entrada', { exact: true }).selectOption({ label: 'Escribir' });
  await page.getByLabel('Salida', { exact: true }).selectOption({ label: 'Ninguna' });
  await page.getByRole('checkbox', { name: 'Cursiva' }).check();
  await expect(page.getByLabel('Color del contorno')).toHaveValue('#101010');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Restablecer estilo del texto' }).click();
  await expect(page.getByLabel('Tipo de letra')).toHaveValue('archivo');
  await expect(page.getByLabel('Contenido')).toHaveValue('Cómic');
  await page.getByRole('button', { name: 'Quitar animación' }).click();
  await expect(page.getByLabel('Entrada', { exact: true })).toHaveValue('');
});

test('el monitor dibuja cada tipo de letra propio, y no uno del sistema', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'escritorio', 'No depende del tamaño de pantalla');
  test.setTimeout(60_000);
  const failures: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') failures.push(message.text());
  });
  await withClips(page, 'naranja.png');
  await page.getByRole('button', { name: 'Texto', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Título', exact: true }).click();
  await page.getByLabel('Contenido').fill('Rgam');
  await page.getByRole('textbox', { name: 'Tamaño (%)' }).fill('40');
  await page.getByRole('textbox', { name: 'Tamaño (%)' }).press('Enter');
  const picture = () =>
    page
      .locator('[data-editor-panel="monitor"] canvas')
      .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  const seen = new Set<string>();
  const fonts = await page.getByLabel('Tipo de letra').locator('option').count();
  for (let index = 0; index < fonts; index++) {
    await page.getByLabel('Tipo de letra').selectOption({ index });
    // Una letra que no se carga cae en la del sistema, y varias saldrían iguales.
    await expect.poll(async () => seen.has(await picture()), `letra ${index}`).toBe(false);
    seen.add(await picture());
  }
  expect(seen.size).toBe(14);
  expect(failures).toEqual([]);
});
