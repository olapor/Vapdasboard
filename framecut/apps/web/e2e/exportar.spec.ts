import { writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  createProject,
  deleteStoredMedia,
  expectAccessible,
  openInspector,
  openTab,
  saved,
} from './helpers';
import { control, monitor, seek, withClips } from './monitor-helpers';
import {
  chooseOptions,
  dialog,
  downloadExport,
  exportButton,
  startExport,
  storedFiles,
  withoutPicker,
  withPicker,
} from './export-helpers';
import { boxes, clapper, describe, frameTimes, readSmall } from './video-file';

/** Exporta de verdad desde la interfaz, y comprueba el archivo con FFmpeg. */

const onlyDesktop = () =>
  test.skip(test.info().project.name !== 'escritorio', 'No depende del tamaño de pantalla');

/** Avisos y errores de la página. Mediabunny avisa por aquí si se carga por duplicado. */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type())) errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

const cancelButton = (page: Page) =>
  dialog(page).getByRole('button', { name: 'Cancelar exportación' });
const percent = async (page: Page) =>
  Number(await dialog(page).getByRole('progressbar').getAttribute('aria-valuenow'));

const SMALL = { width: 32, height: 18 };

/** El monitor, reducido promediando cada zona, como `readSmall` con el archivo. */
const monitorSmall = (page: Page) =>
  monitor(page)
    .locator('canvas')
    .evaluate((canvas: HTMLCanvasElement, { width, height }) => {
      const context = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d')!;
      context.drawImage(canvas, 0, 0);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      const sums = new Float64Array(width * height * 3);
      const counts = new Float64Array(width * height);
      for (let i = 0; i < canvas.width * canvas.height; i++) {
        const x = Math.floor(((i % canvas.width) * width) / canvas.width);
        const y = Math.floor((Math.floor(i / canvas.width) * height) / canvas.height);
        const zone = y * width + x;
        counts[zone]! += 1;
        for (let c = 0; c < 3; c++) sums[zone * 3 + c]! += data[i * 4 + c]!;
      }
      return [...sums].map((sum, i) => sum / counts[Math.floor(i / 3)]!);
    }, SMALL);

const meanDifference = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs((a[i] ?? 0) - (b[i] ?? 0));
  return sum / a.length;
};

test('el vídeo es lo que se ve: título, color y transición', async ({ page }, info) => {
  test.skip(info.project.name === 'tablet', 'Como en el móvil');
  test.setTimeout(60_000);
  const errors = collectErrors(page);
  await withoutPicker(page);
  await withClips(page, 'h264-aac.mp4', 'rgb.mp4');
  await page.getByRole('button', { name: /^Añadir transición/ }).click();
  await page.getByRole('menuitem', { name: 'Fundido encadenado' }).click();
  await page
    .locator('[data-clip-id]')
    .getByRole('button', { name: 'h264-aac.mp4' })
    .first()
    .click({ position: { x: 30, y: 8 } });
  await openInspector(page);
  const saturation = page.getByRole('textbox', { name: 'Saturación', exact: true });
  await saturation.fill('-60');
  await saturation.press('Enter');
  await openTab(page, 'Timeline');
  await page.getByRole('button', { name: 'Añadir pista o texto' }).click();
  await page.getByRole('menuitem', { name: 'Título', exact: true }).click();

  await startExport(page, { resolution: '1280 × 720' });
  const { file, name } = await downloadExport(page, info);
  expect(name).toBe('Monitor.mp4');
  const { video, audio } = describe(file);
  expect(video).toMatchObject({
    codec_name: 'h264',
    width: 1280,
    height: 720,
    r_frame_rate: '25/1',
    nb_read_frames: '150',
    duration: '6.000000',
  });
  expect(audio).toMatchObject({ codec_name: 'aac', sample_rate: '48000', duration: '6.000000' });
  expect(boxes(file).indexOf('moov')).toBeLessThan(boxes(file).indexOf('mdat'));

  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  const frames = readSmall(file, SMALL.width, SMALL.height);
  const differences: string[] = [];
  // Principio, título, tres puntos de la transición, después, y ya sin título.
  for (const frame of [0, 30, 66, 75, 82, 110, 140]) {
    await seek(page, `${Math.floor(frame / 25)}:${String(frame % 25).padStart(2, '0')}`);
    let difference = Infinity;
    await expect
      .poll(
        async () => (difference = meanDifference(await monitorSmall(page), frames[frame] ?? [])),
        { message: `Fotograma ${frame}` },
      )
      .toBeLessThan(3);
    differences.push(difference.toFixed(2));
  }
  console.log('Diferencia media con el monitor (de 255):', differences.join(' '));
  expect(errors).toEqual([]);
});

test('guarda donde se elija, a 29,97 fps exactos y con el sonido en su sitio', async ({
  page,
}, info) => {
  onlyDesktop();
  test.setTimeout(60_000);
  await withPicker(page);
  await withClips(page, 'claqueta.mp4');
  await startExport(page, { frameRate: '29,97', resolution: '640 × 360', quality: 'Alta' });
  await expect(dialog(page).getByText('Guardado donde elegiste')).toBeVisible({ timeout: 40_000 });
  await expect(dialog(page).getByRole('button', { name: 'Guardar vídeo' })).toBeHidden();
  const encoded = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle('disco');
    const bytes = await (await (await folder.getFileHandle('Monitor.mp4')).getFile()).arrayBuffer();
    let text = '';
    for (const byte of new Uint8Array(bytes)) text += String.fromCharCode(byte);
    return btoa(text);
  });
  const file = info.outputPath('elegido.mp4');
  await writeFile(file, Buffer.from(encoded, 'base64'));

  const { video, audio } = describe(file);
  // 4 s a 29,97 son 119,88 fotogramas: el último se completa.
  expect(video).toMatchObject({ width: 640, avg_frame_rate: '30000/1001', nb_read_frames: '120' });
  expect(audio.start_time).toBe('0.000000');
  const { pts, timeBase } = frameTimes(file);
  expect(timeBase).toBe('1/30000');
  expect(pts).toEqual(Array.from({ length: 120 }, (_, i) => i * 1001));

  const { flashes, beeps } = clapper(file);
  console.log('Pitidos (s):', beeps.map((time) => time.toFixed(4)).join(' '));
  expect(beeps).toHaveLength(4);
  beeps.forEach((time, second) => {
    expect(Math.abs(time - second)).toBeLessThan(0.002);
    // La imagen solo puede cambiar con el fotograma siguiente.
    expect((flashes[second] ?? NaN) - time).toBeGreaterThan(-0.002);
    expect((flashes[second] ?? NaN) - time).toBeLessThan(1001 / 30_000 + 0.002);
  });
});

test('cerrar el cuadro de guardar no exporta nada', async ({ page }) => {
  onlyDesktop();
  await withPicker(page, 'cancel');
  await withClips(page, 'naranja.png');
  await startExport(page, { quality: 'Ligera' });
  await expect(dialog(page).getByLabel('Calidad')).toHaveValue('light');
  await expect(dialog(page).getByRole('progressbar')).toBeHidden();
});

test('se cancela al momento, no deja restos y se puede volver a exportar', async ({
  page,
}, info) => {
  onlyDesktop();
  test.setTimeout(60_000);
  await withoutPicker(page);
  await withClips(page, 'h264-aac.mp4');
  await startExport(page);
  await expect.poll(() => percent(page)).toBeGreaterThan(5);
  expect(Object.keys(await storedFiles(page, 'exportaciones'))).toHaveLength(1);
  const workers = page.workers().length;
  await cancelButton(page).click();
  await expect(dialog(page).getByLabel('Resolución')).toBeVisible({ timeout: 500 });
  await expect.poll(() => page.workers().length).toBeLessThan(workers);
  await expect.poll(() => storedFiles(page, 'exportaciones')).toEqual({});

  await chooseOptions(page, { resolution: '640 × 360' });
  await dialog(page).getByRole('button', { name: 'Exportar', exact: true }).click();
  const { file } = await downloadExport(page, info);
  expect(describe(file).video.nb_read_frames).toBe('75');
});

test('cancelar no borra un vídeo que ya existía', async ({ page }) => {
  onlyDesktop();
  await withPicker(page);
  await withClips(page, 'h264-aac.mp4');
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle('disco', { create: true });
    const handle = await folder.getFileHandle('Monitor.mp4', { create: true });
    const writable = await handle.createWritable();
    await writable.write('el de antes');
    await writable.close();
  });
  await startExport(page);
  await expect.poll(() => percent(page)).toBeGreaterThan(5);
  await cancelButton(page).click();
  await expect(dialog(page).getByLabel('Resolución')).toBeVisible();
  expect(await storedFiles(page, 'disco')).toMatchObject({ 'Monitor.mp4': 11 });
  // Chrome escribe en una copia aparte y la borra un instante después de terminar el Worker.
  await expect.poll(() => storedFiles(page, 'disco')).toEqual({ 'Monitor.mp4': 11 });
});

test('mientras exporta se puede editar, y no se sale sin preguntar', async ({ page }, info) => {
  test.setTimeout(60_000);
  await withoutPicker(page);
  await withClips(page, 'h264-aac.mp4', 'rgb.mp4');
  // Primero, para que esté reproduciendo al empezar.
  await control(page, 'Reproducir').click();
  await startExport(page);
  await expect(dialog(page).getByText(/^Quedan unos/)).toBeVisible();
  await expect(dialog(page).getByText(/^\d+ de 150 fotogramas$/)).toBeVisible();
  await expectAccessible(page);
  await dialog(page).getByRole('button', { name: 'Seguir editando' }).click();
  await expect(control(page, 'Reproducir')).toHaveAttribute('aria-disabled', 'true');
  await expect(exportButton(page)).toHaveAccessibleName(/^Exportando \d+\s%$/);

  // Se borra un clip: el vídeo es el de cuando se empezó.
  await openTab(page, 'Timeline');
  await page.locator('[data-clip-id]').nth(1).getByRole('button').first().press('Enter');
  await page.keyboard.press('Delete');
  await expect(page.locator('[data-clip-id]')).toHaveCount(1);
  await saved(page);

  await page.getByRole('link', { name: 'Volver a Proyectos' }).click();
  await expect(page.getByRole('alertdialog', { name: '¿Salir sin el vídeo?' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  const asked = page.waitForEvent('dialog');
  await page.close({ runBeforeUnload: true });
  const question = await asked;
  expect(question.type()).toBe('beforeunload');
  await question.dismiss();

  await expect(exportButton(page)).toHaveAccessibleName('Vídeo listo', { timeout: 40_000 });
  await exportButton(page).click();
  await expect(dialog(page).getByText('Aún sin guardar')).toBeVisible();
  await expectAccessible(page);
  const { file } = await downloadExport(page, info);
  expect(describe(file).video.nb_read_frames).toBe('150');
  await expect(dialog(page).getByText('Enviado a tus descargas')).toBeVisible();

  // Ya guardado, cerrar lo da por terminado y salir no pregunta.
  await page.keyboard.press('Escape');
  await expect(exportButton(page)).toHaveAccessibleName('Exportar');
  await expect(control(page, 'Reproducir')).toHaveAttribute('aria-disabled', 'false');
  await page.getByRole('link', { name: 'Volver a Proyectos' }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('salir del editor detiene la exportación y borra lo que llevara', async ({ page }) => {
  onlyDesktop();
  await withoutPicker(page);
  await withClips(page, 'h264-aac.mp4');
  await startExport(page);
  await expect.poll(() => percent(page)).toBeGreaterThan(5);
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Volver a Proyectos' }).click();
  await page.getByRole('button', { name: 'Salir y descartar' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(() => page.workers().length).toBe(0);
  await expect.poll(() => storedFiles(page, 'exportaciones')).toEqual({});
});

test('lo que deja una pestaña cerrada a mitad se limpia; lo de otra abierta, no', async ({
  page,
  context,
}) => {
  onlyDesktop();
  test.setTimeout(30_000);
  await withoutPicker(page);
  await withClips(page, 'h264-aac.mp4');
  await saved(page);
  const other = await context.newPage();
  await withoutPicker(other);
  await other.goto(page.url());
  await startExport(other);
  await expect.poll(() => percent(other)).toBeGreaterThan(2);

  await page.reload();
  await expect(exportButton(page)).toBeVisible();
  await page.waitForTimeout(500);
  expect(Object.keys(await storedFiles(page, 'exportaciones'))).toHaveLength(1);

  await other.close();
  await expect
    .poll(async () => {
      await page.reload();
      await expect(exportButton(page)).toBeVisible();
      await page.waitForTimeout(300);
      return storedFiles(page, 'exportaciones');
    })
    .toEqual({});
});

test('si falta un archivo se nombra y no se exporta un vídeo incompleto', async ({ page }) => {
  await withoutPicker(page);
  await withClips(page, 'rgb.mp4', 'naranja.png');
  await saved(page);
  await deleteStoredMedia(page, 'naranja.png');
  await page.reload();
  await startExport(page);
  await expect(dialog(page).getByRole('alert')).toHaveText(
    'Falta el archivo «naranja.png» en este navegador. Vuelve a importarlo o quita sus clips.',
  );
  await expectAccessible(page);
  await expect.poll(() => storedFiles(page, 'exportaciones')).toEqual({});
  await dialog(page).getByRole('button', { name: 'Volver a los ajustes' }).click();
  await expect(dialog(page).getByLabel('Resolución')).toBeVisible();
});

test('un proyecto vacío explica por qué no se puede', async ({ page }) => {
  await createProject(page, 'Vacío');
  await exportButton(page).click();
  await expect(dialog(page)).toContainText('Este proyecto está vacío');
  await expect(dialog(page).getByRole('button', { name: 'Exportar' })).toBeHidden();
  await expectAccessible(page);
});

test('sin H.264 no se ofrece nada que no funcione', async ({ page }) => {
  await page.addInitScript(() => {
    VideoEncoder.isConfigSupported = (config) => Promise.resolve({ supported: false, config });
  });
  await withClips(page, 'naranja.png');
  await exportButton(page).click();
  await expect(dialog(page)).toContainText('Este navegador no puede crear vídeo H.264');
  await expect(dialog(page).getByRole('button', { name: 'Exportar' })).toBeHidden();
  await expect(dialog(page).getByRole('combobox')).toHaveCount(0);
  await expectAccessible(page);
});

test('solo deja elegir lo que el dispositivo admite', async ({ page }) => {
  onlyDesktop();
  await page.addInitScript(() => {
    const original = VideoEncoder.isConfigSupported.bind(VideoEncoder);
    VideoEncoder.isConfigSupported = (config) =>
      config.width > 1920 || (config.bitrate ?? 0) > 20_000_000
        ? Promise.resolve({ supported: false, config })
        : original(config);
  });
  await withClips(page, 'naranja.png');
  await exportButton(page).click();
  const sizes = dialog(page).getByLabel('Resolución').locator('option');
  await expect(sizes.first()).toHaveText('3840 × 2160 (no disponible)');
  await expect(sizes.first()).toHaveAttribute('disabled');
  await expect(sizes.filter({ hasText: '(proyecto)' })).toHaveText('1920 × 1080 (proyecto)');
  const submit = dialog(page).getByRole('button', { name: 'Exportar', exact: true });
  await expect(submit).toBeEnabled();

  await chooseOptions(page, { quality: 'Personalizada', bitrate: '30' });
  await expect(dialog(page).getByRole('alert')).toContainText('no puede codificar 1920 × 1080');
  await expect(submit).toBeDisabled();
  await chooseOptions(page, { bitrate: '0' });
  await expect(dialog(page).getByRole('alert')).toHaveText(
    'Escribe un bitrate entre 0,25 y 100 Mb/s.',
  );
  await expect(submit).toBeDisabled();
  await chooseOptions(page, { bitrate: '8' });
  // La foto dura 5 s: (8 + 0,192) Mb/s × 5 s / 8.
  await expect(dialog(page).getByText(/^≈/)).toHaveText(/^≈ 5,1\sMB$/);
  await expect(submit).toBeEnabled();
});

test('sin sitio en el disco se dice antes de empezar', async ({ page }) => {
  onlyDesktop();
  await withoutPicker(page);
  await withClips(page, 'naranja.png');
  await page.evaluate(() => {
    navigator.storage.estimate = () => Promise.resolve({ quota: 10_000_000, usage: 9_999_000 });
  });
  await startExport(page);
  await expect(dialog(page).getByRole('alert')).toContainText('No queda espacio');
  await expect.poll(() => storedFiles(page, 'exportaciones')).toEqual({});
});

test('sin acceso al disco, el vídeo se guarda en memoria', async ({ page }, info) => {
  onlyDesktop();
  await withoutPicker(page);
  await page.addInitScript(() => {
    navigator.storage.getDirectory = () => Promise.reject(new DOMException('', 'SecurityError'));
  });
  await withClips(page, 'rgb.mp4');
  await startExport(page, { resolution: '640 × 360' });
  const { file } = await downloadExport(page, info, 12_000);
  expect(describe(file).video).toMatchObject({ nb_read_frames: '75', width: 640 });
});

test('con el dedo: se comparte, cabe a 390 px y todo mide al menos 44 px', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'movil', 'Interacción táctil');
  test.setTimeout(40_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await withoutPicker(page);
  // Chromium de Linux no comparte archivos: se anota lo que recibiría el sistema.
  await page.addInitScript(() => {
    const shared: string[] = [];
    Object.assign(navigator, {
      shared,
      canShare: ({ files = [] }: ShareData) => files.every((file) => file.type === 'video/mp4'),
      share: ({ files = [] }: ShareData) => {
        shared.push(...files.map((file) => `${file.name} ${file.size > 1000}`));
        return Promise.resolve();
      },
    });
  });
  await withClips(page, 'rgb.mp4');
  const small = (selector: string) =>
    page.locator(`${selector} :is(button, input, select, a)`).evaluateAll((elements) =>
      elements
        .filter((element) => element.checkVisibility())
        .map((element) => [element.getBoundingClientRect(), element.outerHTML] as const)
        .filter(([box]) => Math.round(Math.min(box.width, box.height)) < 44)
        .map(([, html]) => html),
    );
  expect(await small('header')).toEqual([]);
  await expectAccessible(page);
  await exportButton(page).tap();
  await chooseOptions(page, { quality: 'Personalizada', resolution: '640 × 360' });
  expect(await small('[role="dialog"]')).toEqual([]);
  await expectAccessible(page);
  await dialog(page).getByRole('button', { name: 'Exportar', exact: true }).tap();
  await dialog(page).getByRole('button', { name: 'Compartir' }).tap({ timeout: 20_000 });
  await expect(dialog(page).getByText('Compartido')).toBeVisible();
  expect(await small('[role="dialog"]')).toEqual([]);
  await expectAccessible(page);
  expect(await page.evaluate(() => (navigator as unknown as { shared: string[] }).shared)).toEqual([
    'Monitor.mp4 true',
  ]);
});

test('avisa si el navegador no usa la tarjeta gráfica', async ({ page }) => {
  onlyDesktop();
  await page.addInitScript(() => {
    const read = WebGL2RenderingContext.prototype.getParameter;
    WebGL2RenderingContext.prototype.getParameter = function (name: number) {
      const forced = localStorage.getItem('grafica');
      // UNMASKED_RENDERER_WEBGL
      return name === 0x9246 && forced ? forced : (Reflect.apply(read, this, [name]) as unknown);
    };
  });
  const note = dialog(page).getByText('no está usando la tarjeta gráfica');
  await withClips(page, 'h264-aac.mp4');
  for (const [name, count] of [
    ['ANGLE (Google, Vulkan (SwiftShader Device))', 1],
    ['ANGLE (NVIDIA, GeForce RTX 3060 Direct3D11)', 0],
  ] as const) {
    await page.evaluate((value) => localStorage.setItem('grafica', value), name);
    await exportButton(page).click();
    await expect(dialog(page)).toBeVisible();
    await expect(note).toHaveCount(count);
    await expectAccessible(page);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
  }
});
