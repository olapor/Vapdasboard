import { expect, test } from '@playwright/test';
import type { CDPSession, Locator, Page } from '@playwright/test';
import {
  addTitle,
  createProject,
  expectAccessible,
  openInspector,
  openTab,
  saved,
} from './helpers';
import { monitor, pixel, seek, withClips } from './monitor-helpers';

const box = (page: Page) => page.locator('[data-canvas-box]');
/** La caja entera, también lo que se sale del monitor. */
const outline = (page: Page) => page.locator('[data-canvas-outline]');
const corner = (page: Page) => page.locator('[data-handle="corner"]');
const undo = (page: Page) => page.getByRole('button', { name: /^Deshacer/ });
const value = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });

const rect = async (locator: Locator) => {
  const bounds = await locator.boundingBox();
  if (!bounds) throw new Error('No se ve');
  return { ...bounds, cx: bounds.x + bounds.width / 2, cy: bounds.y + bounds.height / 2 };
};
const frame = (page: Page) => rect(monitor(page).locator('canvas'));

/** Punto de la imagen como fracción del ancho y del alto. */
async function at(page: Page, x: number, y: number) {
  const { x: left, y: top, width, height } = await frame(page);
  return [left + x * width, top + y * height] as const;
}

async function drag(page: Page, from: readonly [number, number], to: readonly [number, number]) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
  await page.mouse.move(...to, { steps: 4 });
  await page.mouse.up();
}

const inspectorValue = async (page: Page, name: string) => {
  await openInspector(page);
  return Number(await value(page, name).first().inputValue());
};

async function addSelectedTitle(page: Page) {
  await addTitle(page);
  await expect(box(page)).toBeVisible();
}

const isDark = async (page: Page, x: number, y: number) =>
  Math.max(...(await pixel(page, x, y))) < 40;

test('tocar elige lo que está encima, y arrastrar lo mueve en un solo paso', async ({ page }) => {
  await withClips(page, 'naranja.png');
  await expect(box(page)).toBeVisible();
  // Fuera de la imagen, que es más estrecha que el fotograma, no hay nada que elegir.
  await page.mouse.click(...(await at(page, 0.02, 0.5)));
  await expect(box(page)).toHaveCount(0);
  await page.mouse.click(...(await at(page, 0.5, 0.5)));
  await expect(box(page)).toHaveAccessibleName(/^naranja\.png en la imagen/);
  const before = await rect(outline(page));
  const image = await frame(page);
  expect(before.width / before.height).toBeCloseTo(4 / 3, 1);
  expect(before.height).toBeCloseTo(image.height, 0);

  await drag(page, await at(page, 0.5, 0.5), await at(page, 0.8, 0.8));
  const after = await rect(outline(page));
  expect((after.cx - before.cx) / image.width).toBeCloseTo(0.3, 1);
  expect((after.cy - before.cy) / image.height).toBeCloseTo(0.3, 1);
  // La caja está donde la imagen de verdad.
  await expect.poll(() => isDark(page, 0.3, 0.2)).toBe(true);
  await expect.poll(() => isDark(page, 0.8, 0.8)).toBe(false);

  await expect(undo(page)).toHaveAccessibleName('Deshacer: transformar clip');
  await undo(page).click();
  await expect.poll(async () => (await rect(outline(page))).cx).toBeCloseTo(before.cx, 0);
  await expect(undo(page)).toHaveAccessibleName('Deshacer: añadir clip');
});

test('el imán lleva al centro y enseña las guías', async ({ page }) => {
  await withClips(page, 'naranja.png');
  await page.mouse.click(...(await at(page, 0.5, 0.5)));
  await drag(page, await at(page, 0.5, 0.5), await at(page, 0.7, 0.3));
  await openInspector(page);
  await expect(value(page, 'Posición X (%)').first()).not.toHaveValue('0');

  const image = await frame(page);
  const [x, y] = await at(page, 0.6, 0.4);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - image.width * 0.2 + 4, y + image.height * 0.2 - 4, { steps: 6 });
  await expect(page.locator('[data-guide="x"]').first()).toBeVisible();
  await expect(page.locator('[data-guide="y"]').first()).toBeVisible();
  await page.mouse.up();
  await expect(page.locator('[data-guide]')).toHaveCount(0);
  expect(await inspectorValue(page, 'Posición X (%)')).toBe(0);
  expect(await inspectorValue(page, 'Posición Y (%)')).toBe(0);
});

test('los tiradores escalan y giran, y Escape lo cancela', async ({ page }) => {
  await withClips(page, 'naranja.png');
  await page.mouse.click(...(await at(page, 0.5, 0.5)));
  await expect(corner(page)).toHaveCount(4);
  const image = await frame(page);
  const center = [image.cx, image.cy] as const;

  const grip = await rect(corner(page).nth(2));
  await drag(
    page,
    [grip.cx, grip.cy],
    [center[0] + (grip.cx - center[0]) / 2, center[1] + (grip.cy - center[1]) / 2],
  );
  expect(await inspectorValue(page, 'Escala (%)')).toBeCloseTo(50, -0.5);
  await expect.poll(() => isDark(page, 0.5, 0.1)).toBe(true);

  // En un teléfono, el panel que se acaba de abrir ha movido la imagen.
  const moved = await frame(page);
  const middle = [moved.cx, moved.cy] as const;
  const spin = await rect(page.locator('[data-handle="rotate"]'));
  await drag(page, [spin.cx, spin.cy], [middle[0] - (spin.cy - middle[1]), middle[1] + 2]);
  expect(await inspectorValue(page, 'Rotación (°)')).toBe(90);

  await page.mouse.move(...middle);
  await page.mouse.down();
  await page.mouse.move(middle[0] + 60, middle[1] + 30, { steps: 4 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await inspectorValue(page, 'Posición X (%)')).toBe(0);
  await expect(box(page)).toBeVisible();
});

test('las flechas ajustan la capa sin mover el cabezal', async ({ page }) => {
  await withClips(page, 'naranja.png');
  await page.mouse.click(...(await at(page, 0.5, 0.5)));
  await expect(box(page)).toBeFocused();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('[data-timecode]')).toHaveValue('00:00:00:00');
  expect(await inspectorValue(page, 'Posición X (%)')).toBeCloseTo((30 / 1920) * 100, 1);
  await expectAccessible(page);
});

test('respeta keyframes, pistas bloqueadas y pistas ocultas', async ({ page }) => {
  await withClips(page, 'naranja.png');
  await page.locator('[data-clip-id]').click();
  await openInspector(page);
  await page.getByRole('button', { name: 'Añadir keyframe de Posición X' }).click();
  await openTab(page, 'Timeline');
  await seek(page, '2:00');
  await page.mouse.click(...(await at(page, 0.5, 0.5)));
  await drag(page, await at(page, 0.5, 0.5), await at(page, 0.75, 0.5));
  await openInspector(page);
  await expect(page.getByRole('button', { name: 'Quitar keyframe de Posición X' })).toBeVisible();
  expect(await inspectorValue(page, 'Posición X (%)')).toBeCloseTo(25, -0.5);
  await openTab(page, 'Timeline');
  await seek(page, '0');
  expect(await inspectorValue(page, 'Posición X (%)')).toBe(0);
  await openTab(page, 'Timeline');

  const option = async (name: string) => {
    await page.getByRole('button', { name: 'Opciones de la pista V1' }).click();
    await page.getByRole('menuitemcheckbox', { name }).click();
  };
  await option('Bloquear');
  await expect(corner(page)).toHaveCount(0);
  await page.mouse.click(...(await at(page, 0.5, 0.5)));
  await expect(box(page)).toHaveCount(0);
  await option('Bloquear');
  await page.mouse.click(...(await at(page, 0.5, 0.5)));
  await expect(box(page)).toBeVisible();
  await option('Ocultar');
  await expect(box(page)).toHaveCount(0);
});

test('doble toque en un texto lo edita en la imagen, aunque sea pequeño', async ({ page }) => {
  await createProject(page, 'Rótulo');
  await addSelectedTitle(page);
  // La caja se ajusta al texto, no al fotograma.
  const title = await rect(outline(page));
  const image = await frame(page);
  expect(title.width).toBeLessThan(image.width / 2);
  await expect.poll(() => isDark(page, 0.5, 0.2)).toBe(true);

  await page.mouse.dblclick(title.cx, title.cy);
  const field = page.getByRole('textbox', { name: 'Editar el texto en la imagen' });
  await expect(field).toBeFocused();
  const editor = await rect(field);
  expect(editor.width).toBeCloseTo(title.width, -1);
  expect(editor.cy).toBeCloseTo(title.cy, 0);
  await field.fill('Hola\nqué tal');
  await page.keyboard.press('Control+Enter');
  await expect(field).toHaveCount(0);
  await expect(box(page)).toHaveAccessibleName(/^Hola en la imagen/);
  expect((await rect(outline(page))).height).toBeCloseTo(title.height * 2, -1);
  await expect(undo(page)).toHaveAccessibleName('Deshacer: editar texto');

  // Escape descarta lo escrito, y desde el teclado también se puede abrir.
  await box(page).focus();
  await page.keyboard.press('Enter');
  await field.fill('nada');
  await page.keyboard.press('Escape');
  await expect(box(page)).toHaveAccessibleName(/^Hola en la imagen/);
  await saved(page);
});

test('con dos dedos se escala y se gira', async ({ page }, info) => {
  test.skip(info.project.name === 'escritorio', 'Solo en pantallas táctiles');
  await withClips(page, 'naranja.png');
  const client = await page.context().newCDPSession(page);
  const [x, y] = await at(page, 0.5, 0.5);
  await tap(client, x, y);
  await expect(box(page)).toBeVisible();
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: [number, number][]) =>
    client.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([px, py], id) => ({ x: px, y: py, id })),
    });
  await touch('touchStart', [x - 60, y]);
  await touch('touchStart', [x - 60, y], [x + 60, y]);
  for (let step = 1; step <= 6; step++) {
    const angle = (step / 6) * (Math.PI / 2);
    const reach = 60 - step * 5;
    await touch(
      'touchMove',
      [x - Math.cos(angle) * reach, y - Math.sin(angle) * reach],
      [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach],
    );
  }
  await touch('touchEnd');
  expect(await inspectorValue(page, 'Rotación (°)')).toBe(90);
  expect(await inspectorValue(page, 'Escala (%)')).toBeCloseTo(50, -0.5);
  await undo(page).click();
  expect(await inspectorValue(page, 'Rotación (°)')).toBe(0);
  expect(await inspectorValue(page, 'Escala (%)')).toBe(100);
});

async function tap(client: CDPSession, x: number, y: number) {
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
