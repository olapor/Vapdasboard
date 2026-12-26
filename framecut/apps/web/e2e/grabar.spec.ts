import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createProject, expectAccessible, openTab, saved } from './helpers';
import { control, pixel, seek } from './monitor-helpers';

/** Chromium da una cámara con un dibujo en movimiento y un micrófono que pita cada segundo. */
test.use({
  launchOptions: {
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

const dialog = (page: Page) => page.getByRole('dialog');
const button = (page: Page, name: string | RegExp) => dialog(page).getByRole('button', { name });

/** Anota todas las pistas que abre la página, para saber si se han soltado. */
const watchTracks = (page: Page) =>
  page.addInitScript(() => {
    const tracks: MediaStreamTrack[] = [];
    Object.assign(window, { openedTracks: tracks });
    const devices = MediaDevices.prototype;
    for (const name of ['getUserMedia', 'getDisplayMedia'] as const) {
      const original = devices[name];
      devices[name] = async function (this: MediaDevices, options?: MediaStreamConstraints) {
        const stream = await original.call(this, options);
        tracks.push(...stream.getTracks());
        return stream;
      };
    }
  });
const trackStates = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { openedTracks: MediaStreamTrack[] }).openedTracks.map(
      ({ readyState }) => readyState,
    ),
  );

async function start(page: Page, mode: string) {
  await openTab(page, 'Medios');
  await page.getByRole('button', { name: 'Grabar', exact: true }).click();
  await button(page, new RegExp(`^${mode}`)).click();
  await expect(button(page, 'Empezar a grabar')).toBeVisible();
}

async function record(page: Page, seconds: number) {
  await button(page, 'Empezar a grabar').click();
  await expect(dialog(page).getByText('La grabación empieza en 3')).toBeVisible();
  await expect(dialog(page).getByRole('timer')).toHaveText(`0:0${seconds}`, { timeout: 20_000 });
  await button(page, 'Terminar').click();
  await expect(dialog(page)).toHaveCount(0, { timeout: 20_000 });
}

interface Probe {
  format: { duration: string };
  streams: { codec_type: string; width?: number; height?: number }[];
  packets: { flags: string; pts_time: string }[];
}

/** El archivo tal como ha quedado guardado, visto por ffprobe. */
async function probe(page: Page, path: string): Promise<Probe> {
  const base64 = await page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const open = indexedDB.open('framecut');
        open.onerror = () => reject(open.error ?? new Error());
        open.onsuccess = () => {
          const all = open.result.transaction('media').objectStore('media').getAll();
          all.onsuccess = () => {
            const reader = new FileReader();
            reader.onerror = () => reject(reader.error ?? new Error());
            reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
            reader.readAsDataURL((all.result as { file: Blob }[])[0]!.file);
          };
        };
      }),
  );
  writeFileSync(path, Buffer.from(base64, 'base64'));
  const options = ['-v', 'error', '-of', 'json', '-show_format', '-show_streams', '-show_packets'];
  return JSON.parse(
    execFileSync('ffprobe', [...options, path], { encoding: 'utf8', maxBuffer: 1e8 }),
  ) as Probe;
}

test('la página solo pide lo que necesita para grabar', async ({ page }) => {
  const response = await page.goto('/');
  expect(response?.headers()['permissions-policy']).toBe(
    'camera=(self), microphone=(self), display-capture=(self), geolocation=()',
  );
});

test('graba la voz y la lleva a la biblioteca con su duración', async ({ page }, info) => {
  test.setTimeout(60_000);
  await watchTracks(page);
  await createProject(page, 'Locución');
  await openTab(page, 'Medios');
  await page.getByRole('button', { name: 'Grabar', exact: true }).click();
  expect(await trackStates(page)).toEqual([]); // Abrir la ventana aún no pide nada.
  await expectAccessible(page);
  await button(page, /^Voz/).click();
  await expect
    .poll(async () => Number(await dialog(page).getByRole('meter').getAttribute('aria-valuenow')))
    .toBeGreaterThan(30);
  await expectAccessible(page);
  await record(page, 2);
  expect(await trackStates(page)).toEqual(['ended']);

  const add = page.getByRole('button', { name: /^Añadir Voz .* a la timeline/ });
  await expect(add).toBeVisible();
  await add.click();
  await saved(page);
  const { format, streams } = await probe(page, info.outputPath('voz'));
  expect(streams.map(({ codec_type }) => codec_type)).toEqual(['audio']);
  expect(Number(format.duration)).toBeGreaterThan(1.8);
  expect(Number(format.duration)).toBeLessThan(5);
});

test('graba la cámara en un archivo en el que se busca bien', async ({ page }, info) => {
  test.setTimeout(90_000);
  await watchTracks(page);
  await createProject(page, 'Cámara');
  await start(page, 'Cámara');
  await expect
    .poll(() =>
      dialog(page)
        .locator('video')
        .evaluate((video: HTMLVideoElement) => video.videoWidth),
    )
    .toBeGreaterThan(0);
  await record(page, 3);
  expect(await trackStates(page)).toEqual(['ended', 'ended']);
  await page.getByRole('button', { name: /^Añadir Cámara .* a la timeline/ }).click();
  await saved(page);

  const { format, streams, packets } = await probe(page, info.outputPath('camara'));
  expect(streams.map(({ codec_type }) => codec_type).sort()).toEqual(['audio', 'video']);
  expect(Number(format.duration)).toBeGreaterThan(2.5);
  const video = streams.findIndex(({ codec_type }) => codec_type === 'video');
  const keys = packets.filter(
    (packet) =>
      (packet as unknown as { stream_index: number }).stream_index === video &&
      packet.flags.startsWith('K'),
  );
  expect(keys.length).toBeGreaterThanOrEqual(3);

  // Saltar atrás y adelante da siempre la misma imagen en el mismo instante, y no está vacía.
  await openTab(page, 'Timeline');
  const look = () => Promise.all([0.35, 0.5, 0.65].map((x) => pixel(page, x, 0.5)));
  const settled = async (time: string) => {
    await seek(page, time);
    await page.waitForTimeout(1500);
    return look();
  };
  const first = await settled('0:05');
  const later = await settled('2:00');
  await seek(page, '0:05');
  await expect.poll(look).toEqual(first);
  await seek(page, '2:00');
  await expect.poll(look).toEqual(later);
  expect(Math.max(...first.flat())).toBeGreaterThan(80);
  await expect(control(page, 'Reproducir')).toHaveAttribute('aria-disabled', 'false');
});

test('graba la pantalla con el micrófono', async ({ page }, info) => {
  test.skip(info.project.name !== 'escritorio', 'Los móviles no pueden');
  test.setTimeout(90_000);
  await watchTracks(page);
  await createProject(page, 'Pantalla');
  await start(page, 'Pantalla');
  await record(page, 2);
  expect(new Set(await trackStates(page))).toEqual(new Set(['ended']));
  await expect(page.getByRole('button', { name: /^Añadir Pantalla .* a la timeline/ })).toBeVisible(
    { timeout: 20_000 },
  );
});

test('descartar o cerrar suelta los dispositivos y no guarda nada', async ({ page }) => {
  await watchTracks(page);
  await createProject(page, 'Descartada');
  await start(page, 'Voz');
  await button(page, 'Empezar a grabar').click();
  await expect(dialog(page).getByRole('timer')).toBeVisible({ timeout: 10_000 });
  await page.keyboard.press('Escape'); // No estropea la toma.
  await button(page, 'Descartar').click();
  expect(await trackStates(page)).toEqual(['ended']);
  await button(page, /^Cámara/).click();
  await expect(button(page, 'Empezar a grabar')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect.poll(async () => new Set(await trackStates(page))).toEqual(new Set(['ended']));
  await expect(page.getByText('Este proyecto no tiene medios')).toBeVisible();
});

test('sin permiso, lo explica y se puede volver a intentar', async ({ page }) => {
  await page.addInitScript(() => {
    MediaDevices.prototype.getUserMedia = () =>
      Promise.reject(new DOMException('No', 'NotAllowedError'));
  });
  await createProject(page, 'Sin permiso');
  await openTab(page, 'Medios');
  await page.getByRole('button', { name: 'Grabar', exact: true }).click();
  await button(page, /^Voz/).click();
  await expect(dialog(page).getByRole('alert')).toContainText('El navegador no tiene permiso');
  await expect(button(page, /^Voz/)).toBeVisible();
});
