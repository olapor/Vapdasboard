import { writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Page, TestInfo } from '@playwright/test';
import {
  audioSegments,
  createMediaClip,
  createProject,
  createTextClip,
  FLICKS_PER_SECOND as S,
  FRAME_RATES,
  frameRateKey,
  framesToFlicks,
} from '@framecut/core';
import type { Asset, Clip, ExportSettings, ProjectDocument, Track } from '@framecut/core';
import { openHarness } from './harness/open';
import type { ExportFaults } from './harness/page';
import { decode } from './harness/picture';
import { installNativeAac } from './native-aac';
import {
  boxes,
  clapper,
  compare,
  describe,
  frameTimes,
  readFrame,
  readSmall,
  readSound,
} from './video-file';

/** La exportación del motor, sin interfaz: el archivo se comprueba con FFmpeg. */

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'escritorio', 'No depende del tamaño de pantalla');
  await openHarness(page);
});

const asset = (name: string, audio = true): Asset => ({
  kind: 'video',
  id: name,
  name,
  bytes: 1,
  duration: 3 * S,
  width: 320,
  height: 180,
  averageFrameRate: 25,
  videoCodec: 'H.264',
  audio: audio ? { codec: 'AAC', channels: 1, sampleRate: 48000 } : null,
});

const clip = (assetId: string, seconds: number, start = 0) =>
  createMediaClip({
    id: `${assetId}-${start}`,
    assetId,
    start: start * S,
    duration: Math.round(seconds * S),
    sourceIn: 0,
    sourceOut: Math.round(seconds * S),
    speed: 1,
  });

const track = (kind: Track['kind'], ...clips: Clip[]): Track => ({
  id: `${kind}-${clips[0]?.id}`,
  kind,
  name: 'x',
  muted: false,
  hidden: false,
  locked: false,
  transitions: [],
  clips,
});

function project(assets: Asset[], ...tracks: Track[]): ProjectDocument {
  const base = createProject({ name: 'x' }, { createId: () => 'id', now: new Date(0) });
  return {
    ...base,
    settings: { ...base.settings, width: 320, height: 180 },
    assets: Object.fromEntries(assets.map((item) => [item.id, item])),
    tracks,
  };
}

const settings = (changes: Partial<ExportSettings> = {}): ExportSettings => ({
  width: 320,
  height: 180,
  frameRate: { num: 25, den: 1 },
  videoBitrate: 2_000_000,
  audioBitrate: 192_000,
  ...changes,
});

const run = (
  page: Page,
  document: ProjectDocument,
  options: ExportSettings,
  faults: ExportFaults = {},
) =>
  page.evaluate((args) => window.harness.exportVideo(...args), [
    document,
    options,
    faults,
  ] as const);

async function exportTo(
  page: Page,
  info: TestInfo,
  document: ProjectDocument,
  options: ExportSettings,
  faults?: ExportFaults,
): Promise<string> {
  const result = await run(page, document, options, faults);
  expect(result.code).toBeUndefined();
  expect(result.state).toBe('cerrado');
  const file = info.outputPath('exportado.mp4');
  await writeFile(file, Buffer.from(result.base64 ?? '', 'base64'));
  return file;
}

test('el archivo es un MP4 normal, con el índice delante y el color etiquetado', async ({
  page,
}, info) => {
  const document = project([asset('h264-aac.mp4')], track('video', clip('h264-aac.mp4', 2)));
  const file = await exportTo(page, info, document, settings());
  const { video, audio, format } = describe(file);
  expect(video).toMatchObject({
    codec_name: 'h264',
    profile: 'High',
    width: 320,
    height: 180,
    pix_fmt: 'yuv420p',
    color_range: 'tv',
    color_space: 'bt709',
    color_transfer: 'bt709',
    color_primaries: 'bt709',
    r_frame_rate: '25/1',
    avg_frame_rate: '25/1',
    nb_read_frames: '50',
    start_time: '0.000000',
    duration: '2.000000',
  });
  expect(audio).toMatchObject({
    codec_name: 'aac',
    profile: 'LC',
    sample_rate: '48000',
    channels: 2,
    start_time: '0.000000',
    duration: '2.000000',
  });
  expect(format.duration).toBe('2.000000');
  const order = boxes(file);
  expect(order.indexOf('moov')).toBeGreaterThan(-1);
  expect(order.indexOf('moov')).toBeLessThan(order.indexOf('mdat'));
});

test('los fps son exactos y no se acumula error', async ({ page }, info) => {
  test.setTimeout(60_000);
  const document = project([asset('rgb.mp4', false)], track('video', clip('rgb.mp4', 3)));
  for (const frameRate of FRAME_RATES) {
    const file = await exportTo(page, info, document, settings({ frameRate }));
    const { video, audio } = describe(file);
    const { num, den } = frameRate;
    const count = Math.ceil((3 * num) / den);
    expect(video.avg_frame_rate, frameRateKey(frameRate)).toBe(frameRateKey(frameRate));
    expect(video.r_frame_rate).toBe(frameRateKey(frameRate));
    expect(Number(video.nb_read_frames)).toBe(count);
    const { pts, timeBase } = frameTimes(file);
    expect(timeBase).toBe(`1/${num}`);
    expect(pts).toEqual(Array.from({ length: count }, (_, i) => i * den));
    // El sonido dura lo mismo que la imagen, con un error de menos de una muestra.
    expect(Math.abs(Number(audio.duration) - (count * den) / num)).toBeLessThan(1 / 48_000);
  }
});

test('cada fotograma coincide con la vista previa', async ({ page }, info) => {
  test.setTimeout(60_000);
  const first: Clip = {
    ...clip('h264-aac.mp4', 2),
    color: {
      exposure: 0.2,
      contrast: 0.2,
      saturation: 0.4,
      temperature: 0.3,
      tint: -0.1,
      highlights: -0.3,
      shadows: 0.3,
    },
  };
  const second: Clip = {
    ...clip('rgb.mp4', 2, 2),
    effects: [
      { type: 'vignette', amount: 0.7 },
      { type: 'blur', amount: 0.2 },
    ],
    transform: { x: 0.1, y: -0.1, scale: 0.8, rotation: 12, opacity: 0.9 },
  };
  const title = createTextClip({
    id: 'titulo',
    start: 0,
    duration: 4 * S,
    preset: 'title',
    content: 'Exportación',
  });
  const video: Track = {
    ...track('video', first, second),
    transitions: [{ from: first.id, to: second.id, type: 'dissolve', duration: S }],
  };
  const base = project(
    [asset('h264-aac.mp4'), asset('rgb.mp4', false)],
    video,
    track('text', title),
  );
  const document = {
    ...base,
    settings: { ...base.settings, width: 1280, height: 720, background: '#203040' },
  };
  const size = { width: 1280, height: 720 };
  const file = await exportTo(
    page,
    info,
    document,
    settings({ ...size, videoBitrate: 12_000_000 }),
  );
  // Principio, tramo corregido, tres puntos de la transición, efectos y final.
  const frames = [0, 24, 38, 45, 50, 57, 62, 75, 99];
  const { pictures, problems } = await page.evaluate(
    (args) => window.harness.renderTimes(...args),
    [
      document,
      frames.map((frame) => framesToFlicks(frame, { num: 25, den: 1 })),
      { ...size, mode: 'render' },
    ] as const,
  );
  expect(problems).toEqual([]);
  const compared = pictures.map((picture, i) =>
    compare(readFrame(file, frames[i] ?? 0), decode(picture)),
  );
  console.log('PSNR (dB):', compared.map(({ psnr }) => psnr.toFixed(1)).join(' '));
  console.log(
    'Desvío por zonas (de 255):',
    compared.map((item) => item.shift.toFixed(2)).join(' '),
  );
  for (const { psnr, shift } of compared) {
    expect(psnr).toBeGreaterThan(36);
    expect(shift).toBeLessThan(4);
  }
  // El fotograma vecino se parece menos: ninguno va adelantado ni retrasado.
  const [reference] = pictures;
  if (!reference) throw new Error('Sin imagen');
  const neighbour = compare(readFrame(file, 1), decode(reference));
  expect(neighbour.psnr).toBeLessThan((compared[0]?.psnr ?? 0) - 3);
});

test('los colores planos salen exactos, también con anchos que no son múltiplos de cuatro', async ({
  page,
}, info) => {
  const colors = ['#ffffff', '#000000', '#808080', '#ff0000', '#00ff00', '#0000ff', '#ffb020'];
  for (const background of colors) {
    const title = createTextClip({
      id: 't',
      start: 0,
      duration: S / 5,
      preset: 'title',
      content: ' ',
    });
    const base = project([], track('text', title));
    const document = { ...base, settings: { ...base.settings, background } };
    const file = await exportTo(page, info, document, settings({ width: 318 }));
    const { data, width, height } = readFrame(file, 3);
    expect([width, height]).toEqual([318, 180]);
    const expected = [1, 3, 5].map((at) => Number.parseInt(background.slice(at, at + 2), 16));
    // Lejos del borde: ahí, por su cuenta, el codificador se aparta unos niveles.
    for (const [x, y] of [
      [20, 20],
      [301, 20],
      [160, 90],
      [300, 161],
    ] as const) {
      const at = y * width + x;
      for (const [i, value] of expected.entries()) {
        const actual = data[at * 4 + i] ?? 0;
        expect(Math.abs(actual - value), `${background} en ${x}, ${y}`).toBeLessThanOrEqual(3);
      }
    }
  }
});

function offsets(file: string): number[] {
  const { flashes, beeps } = clapper(file);
  expect(flashes.length).toBeGreaterThanOrEqual(3);
  expect(beeps).toHaveLength(flashes.length);
  return flashes.map((flash, i) => (flash - (beeps[i] ?? 0)) * 1000);
}

test('imagen y sonido van a la vez, al principio y al final', async ({ page }, info) => {
  const document = project(
    [{ ...asset('claqueta.mp4'), duration: 4 * S } as Asset],
    track('video', clip('claqueta.mp4', 4)),
  );
  const file = await exportTo(page, info, document, settings());
  const measured = offsets(file);
  console.log('Imagen respecto al sonido (ms):', measured.map((ms) => ms.toFixed(2)).join(', '));
  for (const ms of measured) expect(Math.abs(ms)).toBeLessThan(3);
});

test('mide y descuenta el retardo que no declara un codificador AAC del sistema', async ({
  page,
}, info) => {
  const calls = await installNativeAac(page);
  const document = project(
    [{ ...asset('claqueta.mp4'), duration: 4 * S } as Asset],
    track('video', clip('claqueta.mp4', 4)),
  );
  const file = await exportTo(page, info, document, settings());
  expect(calls()).toBe(2); // Una para medir y otra para el archivo.
  const measured = offsets(file);
  console.log('Con retardo oculto (ms):', measured.map((ms) => ms.toFixed(2)).join(', '));
  for (const ms of measured) expect(Math.abs(ms)).toBeLessThan(3);
  expect(describe(file).audio).toMatchObject({ start_time: '0.000000', duration: '4.000000' });
});

test('el sonido exportado es la mezcla, muestra a muestra y sin envolver los picos', async ({
  page,
}, info) => {
  const loud = (start: number): Clip => {
    const base = clip('claqueta.mp4', 2, 0);
    return { ...base, id: `fuerte-${start}`, audio: { ...base.audio, volume: 2 } };
  };
  const document = project([asset('claqueta.mp4')], track('video', loud(1)), {
    ...track('video', loud(2)),
    id: 'otra',
  });
  const file = await exportTo(page, info, document, settings());
  const { left } = await page.evaluate((args) => window.harness.mix(...args), [
    audioSegments(document),
    { sampleRate: 48_000, count: 96_000 },
  ] as const);
  expect(Math.max(...left.slice(0, 9000))).toBeGreaterThan(2);
  const clipped = left.map((value) => Math.min(1, Math.max(-1, value)));
  const sound = readSound(file);
  /** Error medio si el archivo fuera `lag` muestras por detrás. */
  const error = (lag: number) => {
    let sum = 0;
    for (let i = 2000; i < 9000; i++) sum += ((sound[i + lag] ?? 0) - (clipped[i] ?? 0)) ** 2;
    return Math.sqrt(sum / 7000);
  };
  const lags = Array.from({ length: 41 }, (_, i) => i - 20);
  const best = lags.reduce((a, b) => (error(b) < error(a) ? b : a));
  console.log(`Desfase del sonido: ${best} muestras; error ${error(best).toFixed(4)}`);
  expect(best).toBe(0);
  // Una muestra que diera la vuelta de +1 a -1 dispararía el error.
  expect(error(0)).toBeLessThan(0.08);
});

test('si se pierde la tarjeta gráfica y vuelve, no falta ni sobra nada', async ({ page }, info) => {
  const document = project([asset('h264-aac.mp4')], track('video', clip('h264-aac.mp4', 1)));
  const whole = await exportTo(page, info, document, settings());
  const expected = readSmall(whole, 32, 18);
  const file = await exportTo(page, info, document, settings(), {
    loseContextAt: 10,
    restoreAfter: 200,
  });
  const actual = readSmall(file, 32, 18);
  expect(actual.length).toBe(25);
  actual.forEach((frame, i) => {
    const difference = frame.reduce((sum, v, j) => sum + Math.abs(v - (expected[i]?.[j] ?? 0)), 0);
    expect(difference / frame.length, `Fotograma ${i}`).toBeLessThan(2);
  });
});

test('si no vuelve, se dice y no queda nada a medias', async ({ page }) => {
  test.setTimeout(30_000);
  const document = project([asset('h264-aac.mp4')], track('video', clip('h264-aac.mp4', 1)));
  const result = await run(page, document, settings(), { loseContextAt: 5 });
  expect(result).toMatchObject({ code: 'graphics-lost', state: 'abortado', reported: 5 });
});

test('cada problema tiene su código y el destino se descarta', async ({ page }) => {
  test.setTimeout(40_000);
  const good = project([asset('h264-aac.mp4')], track('video', clip('h264-aac.mp4', 3)));
  const failure = async (
    document: ProjectDocument,
    options = settings(),
    faults: ExportFaults = {},
  ) => {
    const { code, detail, state } = await run(page, document, options, faults);
    expect(state).toBe(code === 'storage-full' ? 'abierto' : 'abortado');
    return `${code} ${detail}`.trim();
  };
  expect(await failure(project([]))).toBe('empty');
  const missing = project([asset('nada.mp4')], track('video', clip('nada.mp4', 1)));
  expect(await failure(missing)).toBe('source-missing nada.mp4');
  // Se avisa antes de empezar aunque el que falta salga al final.
  const late = project(
    [asset('h264-aac.mp4'), asset('nada.mp4')],
    track('video', clip('h264-aac.mp4', 3), clip('nada.mp4', 1, 3)),
  );
  const { reported, code } = await run(page, late, settings());
  expect([reported, code]).toEqual([0, 'source-missing']);
  const damaged = project([asset('cortado.mp4')], track('video', clip('cortado.mp4', 1)));
  expect(await failure(damaged)).toBe('source-unreadable cortado.mp4');
  expect(
    await failure(good, settings({ width: 7680, height: 4320, frameRate: { num: 60, den: 1 } })),
  ).toBe('unsupported-video');
  expect(await failure(good, settings({ videoBitrate: 20_000_000 }), { diskBytes: 100_000 })).toBe(
    'storage-full',
  );
});
