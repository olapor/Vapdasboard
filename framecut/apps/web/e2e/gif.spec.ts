import { expect, test } from '@playwright/test';
import type { Page, TestInfo } from '@playwright/test';
import { expectAccessible, saved } from './helpers';
import { withClips } from './monitor-helpers';
import { dialog, exportButton, storedFiles, withoutPicker } from './export-helpers';
import { gifFrames, readSmall } from './video-file';

async function openGif(page: Page) {
  await exportButton(page).click();
  await dialog(page).getByRole('button', { name: 'GIF animado' }).click();
}
const start = (page: Page) =>
  dialog(page).getByRole('button', { name: 'Exportar', exact: true }).click();

async function download(page: Page, info: TestInfo) {
  const save = dialog(page).getByRole('button', { name: 'Guardar GIF' });
  await expect(save).toBeVisible({ timeout: 40_000 });
  const downloading = page.waitForEvent('download');
  await save.click();
  const result = await downloading;
  const file = info.outputPath('descargado.gif');
  await result.saveAs(file);
  return { file, name: result.suggestedFilename() };
}

test('un tramo del proyecto sale en GIF, con sus colores y a su ritmo', async ({ page }, info) => {
  test.setTimeout(60_000);
  await withoutPicker(page);
  await withClips(page, 'rgb.mp4');
  await openGif(page);
  await expect(dialog(page).getByLabel('Dura (s)')).toHaveValue('3');
  await expectAccessible(page);

  // Un tramo imposible se explica y no deja seguir.
  await dialog(page).getByLabel('Empieza en (s)').fill('9');
  await expect(dialog(page).getByRole('alert')).toContainText('Empieza entre 0 y 3 segundos');
  await expect(dialog(page).getByRole('button', { name: 'Exportar', exact: true })).toBeDisabled();
  await dialog(page).getByLabel('Empieza en (s)').fill('0,5');
  await dialog(page).getByLabel('Dura (s)').fill('2');
  await expect(dialog(page).getByRole('alert')).toHaveCount(0);

  await dialog(page).getByLabel('Tamaño').selectOption('320x180');
  await dialog(page).getByLabel('Fotogramas por segundo').selectOption('15');
  await start(page);
  const { file, name } = await download(page, info);
  await expectAccessible(page);
  expect(name).toBe('Monitor.gif');

  const { width, height, delays } = gifFrames(file);
  expect([width, height]).toEqual([320, 180]);
  // Lo quieto no se repite: cada fotograma dura hasta que algo cambia, y la suma es exacta.
  expect(delays.length).toBeLessThanOrEqual(30);
  expect(delays.reduce((sum, delay) => sum + delay, 0)).toBeCloseTo(2, 5);
  // rgb.mp4 cambia de color cada segundo: rojo, verde y azul.
  const colors = readSmall(file, 1, 1).map((pixel) =>
    Math.max(...pixel) === 0 ? -1 : pixel.indexOf(Math.max(...pixel)),
  );
  expect([...new Set(colors)]).toEqual([0, 1, 2]);
});

test('se cancela, no deja restos y sin H.264 también se puede', async ({ page }) => {
  test.skip(test.info().project.name !== 'escritorio', 'No depende del tamaño de pantalla');
  await withoutPicker(page);
  await page.addInitScript(() => {
    VideoEncoder.isConfigSupported = (config) => Promise.resolve({ supported: false, config });
  });
  await withClips(page, 'h264-aac.mp4');
  await saved(page);
  await exportButton(page).click();
  await expect(dialog(page).getByText(/no puede crear vídeo H.264/)).toBeVisible();
  await dialog(page).getByRole('button', { name: 'GIF animado' }).click();
  await dialog(page).getByLabel('Tamaño').selectOption({ index: 0 });
  await start(page);
  const bar = dialog(page).getByRole('progressbar');
  await expect.poll(async () => Number(await bar.getAttribute('aria-valuenow'))).toBeGreaterThan(3);
  await dialog(page).getByRole('button', { name: 'Cancelar exportación' }).click();
  await expect(dialog(page).getByLabel('Tamaño')).toBeVisible();
  await expect.poll(() => storedFiles(page, 'exportaciones')).toEqual({});
});

test('un proyecto largo avisa del límite', async ({ page }) => {
  await withClips(page, 'naranja.png');
  const duration = page.getByRole('radio', { name: 'Velocidad' });
  await page.locator('[data-clip-id]').getByRole('button').first().press('Enter');
  const inspector = page.getByRole('tab', { name: 'Inspector', exact: true });
  if (await inspector.count()) await inspector.click();
  await duration.check({ force: true });
  await page.getByLabel('Duración').fill('00:00:50:00');
  await page.getByLabel('Duración').press('Enter');
  await openGif(page);
  await expect(dialog(page).getByText('Un GIF puede durar 30 segundos como mucho.')).toBeVisible();
  await expect(dialog(page).getByLabel('Dura (s)')).toHaveValue('30');
  await dialog(page).getByLabel('Dura (s)').fill('31');
  await expect(dialog(page).getByRole('alert')).toBeVisible();
  await dialog(page).getByLabel('Dura (s)').fill('30');
  await dialog(page).getByLabel('Tamaño').selectOption({ index: 0 });
  await dialog(page).getByLabel('Fotogramas por segundo').selectOption('20');
  await expect(dialog(page).getByText(/muchos sitios no lo admitirán/)).toBeVisible();
});
