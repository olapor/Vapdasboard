import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createProject, expectAccessible, fixture, openInspector, openTab, saved } from './helpers';
import { downloadExport, startExport, withoutPicker } from './export-helpers';
import { withClips } from './monitor-helpers';
import { clapper } from './video-file';

const clip = (page: Page, name: string) =>
  page.locator('[data-clip-id]').getByRole('button', { name });
const presets = (page: Page) => page.getByRole('group', { name: 'Curvas preparadas' });
const points = (page: Page) => page.getByRole('slider', { name: /^Punto de velocidad/ });
const duration = (page: Page) => page.getByLabel('Duración');

async function openSpeed(page: Page) {
  await createProject(page, 'Ritmo');
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles([fixture('h264-aac.mp4'), fixture('naranja.png')]);
  await page.getByRole('button', { name: 'Añadir h264-aac.mp4 a la timeline' }).click();
  await page.getByRole('button', { name: 'Añadir naranja.png a la timeline' }).click();
  await openTab(page, 'Timeline');
  await clip(page, 'h264-aac.mp4')
    .first()
    .click({ position: { x: 30, y: 8 } });
  await openInspector(page);
  await page.getByRole('radio', { name: 'Velocidad' }).check({ force: true });
}

test('una curva preparada cambia la duración, se retoca y se guarda', async ({ page }) => {
  test.setTimeout(30_000);
  await openSpeed(page);
  await expect(duration(page)).toHaveValue('00:00:03:00');
  await page.getByRole('button', { name: 'Curva', exact: true }).click();
  // De entrada es plana: nada cambia.
  await expect(points(page)).toHaveCount(5);
  await expect(duration(page)).toHaveValue('00:00:03:00');
  await expect(page.getByLabel('Velocidad (%)')).toHaveCount(0);
  await expectAccessible(page);

  await presets(page).getByRole('button', { name: 'Bala' }).click();
  await expect(presets(page).getByRole('button', { name: 'Bala' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(duration(page)).not.toHaveValue('00:00:03:00');
  const preset = await duration(page).inputValue();
  await expect(page.getByLabel('Conservar el tono')).toBeChecked();

  // Con el teclado: un punto más, más lento, y fuera.
  const count = await points(page).count();
  await points(page).nth(2).focus();
  await page.keyboard.press('Enter');
  await expect(points(page)).toHaveCount(count + 1);
  await points(page).nth(2).press('Shift+ArrowDown');
  await expect(duration(page)).not.toHaveValue(preset);
  await points(page).nth(2).press('Delete');
  await expect(points(page)).toHaveCount(count);
  // Los extremos no se quitan.
  await points(page).first().press('Delete');
  await expect(points(page)).toHaveCount(count);

  await openTab(page, 'Timeline');
  await expect(clip(page, 'h264-aac.mp4 · curva')).toHaveCount(1);
  await saved(page);
  await page.reload();
  await openTab(page, 'Timeline');
  await expect(clip(page, 'h264-aac.mp4 · curva')).toHaveCount(1);

  await clip(page, 'h264-aac.mp4')
    .first()
    .click({ position: { x: 20, y: 8 } });
  await openInspector(page);
  await page.getByRole('button', { name: 'Fija', exact: true }).click();
  await expect(duration(page)).toHaveValue('00:00:03:00');
  await expect(page.getByLabel('Velocidad (%)')).toHaveValue('100');
});

test('arrastrar un punto es un solo paso y devuelve a su sitio lo que empujó', async ({ page }) => {
  await openSpeed(page);
  await page.getByRole('button', { name: 'Curva', exact: true }).click();
  await points(page).nth(2).scrollIntoViewIfNeeded();
  const box = await points(page).nth(2).boundingBox();
  if (!box) throw new Error('Falta el punto');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 40, { steps: 4 });
  await expect(duration(page)).not.toHaveValue('00:00:03:00');
  await page.mouse.move(x, y, { steps: 4 });
  await expect(duration(page)).toHaveValue('00:00:03:00');
  await page.mouse.move(x, y + 40, { steps: 4 });
  await page.mouse.up();
  await expect(duration(page)).not.toHaveValue('00:00:03:00');
  await page.getByRole('button', { name: 'Deshacer: cambiar curva de velocidad' }).click();
  await expect(duration(page)).toHaveValue('00:00:03:00');
  await openTab(page, 'Timeline');
  await expect(clip(page, 'naranja.png')).toHaveAccessibleName(/de 00:00:03:00 a/);
});

test('en el vídeo exportado, imagen y sonido siguen la misma curva', async ({ page }, info) => {
  test.skip(info.project.name !== 'escritorio', 'No depende del tamaño de pantalla');
  test.setTimeout(60_000);
  await withoutPicker(page);
  await withClips(page, 'claqueta.mp4');
  await clip(page, 'claqueta.mp4')
    .first()
    .click({ position: { x: 30, y: 8 } });
  await page.getByRole('radio', { name: 'Velocidad' }).check({ force: true });
  await page.getByRole('button', { name: 'Curva', exact: true }).click();
  // Lento al principio y rápido al final.
  await points(page).first().focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowDown');
  await points(page).last().focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowUp');
  await startExport(page, { resolution: '640 × 360' });
  const { file } = await downloadExport(page, info);
  const { flashes, beeps } = clapper(file);
  console.log('Pitidos (s):', beeps.map((time) => time.toFixed(3)).join(' '));
  expect(beeps).toHaveLength(4);
  const gaps = beeps.slice(1).map((time, index) => time - (beeps[index] ?? 0));
  expect(gaps[0]).toBeGreaterThan((gaps[2] ?? 0) + 0.3);
  beeps.forEach((time, index) => {
    // Un fotograma, más lo que el estirado puede mover un ataque.
    expect(Math.abs((flashes[index] ?? NaN) - time)).toBeLessThan(0.04 + 0.025);
  });
});
