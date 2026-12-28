import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  createMediaClip,
  createProject,
  FLICKS_PER_SECOND as S,
  framesToFlicks,
  rampElapsed,
  rampSource,
} from '@framecut/core';
import type { Asset, AudioSegment, MediaClip, ProjectDocument } from '@framecut/core';
import { openHarness } from './harness/open';
import { at, decode } from './harness/picture';
import type { Rgb } from './harness/picture';

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'escritorio', 'No depende del tamaño de pantalla');
  await openHarness(page);
});

/** En el banco de pruebas, la clave de cada recurso es el nombre de su archivo. */
const video = (name: string, seconds = 3): Asset => ({
  kind: 'video',
  id: name,
  name,
  bytes: 1,
  duration: seconds * S,
  width: 320,
  height: 180,
  averageFrameRate: 25,
  videoCodec: 'H.264',
  audio: null,
});

type ClipInit = Pick<MediaClip, 'assetId'> & Partial<MediaClip>;

function project(...clips: ClipInit[]): ProjectDocument {
  const base = createProject({ name: 'x' }, { createId: () => 'id', now: new Date(0) });
  return {
    ...base,
    assets: Object.fromEntries(clips.map(({ assetId }) => [assetId, video(assetId)])),
    // Cada clip en su pista, de abajo arriba.
    tracks: clips.map((clip, index) => ({
      id: `pista-${index}`,
      kind: 'video',
      name: `V${index}`,
      muted: false,
      hidden: false,
      locked: false,
      transitions: [],
      clips: [
        createMediaClip({
          id: `clip-${index}`,
          start: 0,
          duration: 3 * S,
          sourceIn: 0,
          sourceOut: 3 * S,
          speed: 1,
          ...clip,
        }),
      ],
    })),
  };
}

const frames = (count: number, from = 0) =>
  Array.from({ length: count }, (_, i) => framesToFlicks(from + i, { num: 25, den: 1 }));

const renderTimes = async (
  page: Page,
  document: ProjectDocument,
  times: number[],
  mode: 'render' | 'renderNext',
) =>
  page.evaluate(([doc, list, options]) => window.harness.renderTimes(doc, list, options), [
    document,
    times,
    { width: 160, height: 90, mode },
  ] as const);

const colorName = ([r, g, b]: Rgb) =>
  r > 150 && g < 90 && b < 90 ? 'rojo' : g > 150 && r < 90 ? 'verde' : b > 150 ? 'azul' : 'otro';

test('cada instante muestra su fotograma, en orden o salteado', async ({ page }) => {
  const document = project({ assetId: 'rgb.mp4' });
  const times = frames(75);
  const { pictures, problems } = await renderTimes(page, document, times, 'renderNext');
  expect(problems).toEqual([]);
  expect(pictures.map((picture) => colorName(at(decode(picture), 0.5, 0.5)))).toEqual(
    times.map((_, i) => (i < 25 ? 'rojo' : i < 50 ? 'verde' : 'azul')),
  );
  // Buscando, el resultado es idéntico al de la lectura seguida.
  const order = [74, 0, 24, 25, 24, 49, 50, 26, 25];
  const sought = await renderTimes(
    page,
    document,
    frames(75).filter((_, i) => order.includes(i)),
    'render',
  );
  const sorted = [...new Set(order)].sort((a, b) => a - b);
  expect(sought.pictures).toEqual(sorted.map((i) => pictures[i]));
  const jumping = await renderTimes(
    page,
    document,
    order.map((i) => times[i] ?? 0),
    'render',
  );
  expect(jumping.pictures).toEqual(order.map((i) => pictures[i]));
});

test('WebM redondea sus tiempos, pero no se repite ni se salta ningún fotograma', async ({
  page,
}) => {
  const document = project({ assetId: 'vp9-opus.webm' });
  const { pictures } = await renderTimes(page, document, frames(75), 'renderNext');
  expect(new Set(pictures.map((picture) => picture.base64)).size).toBe(75);
});

test('velocidad, recorte y clips que empiezan más tarde', async ({ page }) => {
  // Desde el segundo 1 del original al doble de velocidad: medio segundo verde y medio azul.
  const document = project({
    assetId: 'rgb.mp4',
    start: S,
    duration: S,
    sourceIn: S,
    speed: 2,
  });
  for (const mode of ['renderNext', 'render'] as const) {
    const { pictures } = await renderTimes(page, document, frames(27, 24), mode);
    const names = pictures.map((picture) => colorName(at(decode(picture), 0.5, 0.5)));
    expect(names, mode).toEqual(
      names.map((_, i) => (i < 1 || i > 25 ? 'otro' : i < 14 ? 'verde' : 'azul')),
    );
  }
});

test('en una transición, exportar y buscar dan la misma imagen', async ({ page }) => {
  // El segundo clip empieza en el principio del original: antes del corte queda congelado en él.
  const document = project({ assetId: 'h264-aac.mp4', duration: S, sourceOut: S });
  const [track] = document.tracks;
  if (!track) throw new Error('Falta la pista');
  const second = createMediaClip({
    id: 'clip-1',
    assetId: 'h264-aac.mp4',
    start: S,
    duration: S,
    sourceIn: 0,
    sourceOut: S,
    speed: 1,
  });
  track.clips.push(second);
  track.transitions.push({ from: 'clip-0', to: 'clip-1', type: 'dissolve', duration: S });
  const all = await renderTimes(page, document, frames(50), 'renderNext');
  expect(all.problems).toEqual([]);
  const picked = [0, 12, 13, 20, 24, 25, 30, 37, 38, 49];
  const times = picked.map((i) => frames(50)[i] ?? 0);
  const sought = await renderTimes(page, document, times, 'render');
  expect(sought.pictures).toEqual(picked.map((i) => all.pictures[i]));
});

test('un archivo que falta o está roto se comunica, y el resto se sigue viendo', async ({
  page,
}) => {
  const document = project(
    { assetId: 'rgb.mp4' },
    { assetId: 'no-existe.mp4' },
    { assetId: 'falso.mp4' },
  );
  for (const mode of ['renderNext', 'render'] as const) {
    const { pictures, problems } = await renderTimes(page, document, [0], mode);
    expect(problems).toEqual(
      expect.arrayContaining([
        { assetId: 'no-existe.mp4', reason: 'missing' },
        { assetId: 'falso.mp4', reason: 'unreadable' },
      ]),
    );
    expect(pictures.map((picture) => colorName(at(decode(picture), 0.5, 0.5)))).toEqual(['rojo']);
  }
});

test.describe('sonido', () => {
  const RATE = 48000;
  const segment = (assetId: string, changes: Partial<AudioSegment> = {}): AudioSegment => ({
    clipId: assetId,
    assetId,
    start: 0,
    duration: 4 * S,
    sourceIn: 0,
    speed: 1,
    keepPitch: false,
    gain: [{ time: 0, value: 1 }],
    ...changes,
  });
  const mix = (page: Page, segments: AudioSegment[], count: number, block = count, start = 0) =>
    page.evaluate(([list, range, size]) => window.harness.mix(list, range, size), [
      segments,
      { sampleRate: RATE, count, start },
      block,
    ] as const);
  const peak = (samples: number[], from: number, to: number) =>
    Math.max(...samples.slice(from * RATE, to * RATE).map(Math.abs));
  /** Frecuencia de un tono, contando pasos por cero. */
  const pitch = (samples: number[], from: number, to: number) => {
    const part = samples.slice(from * RATE, to * RATE);
    const crossings = part.filter((value, i) => i > 0 && value >= 0 && (part[i - 1] ?? 0) < 0);
    return crossings.length / (to - from);
  };
  const onset = (samples: number[], after: number) =>
    samples.findIndex((value, i) => i > after * RATE && Math.abs(value) > 0.1) / RATE;

  test('los pitidos suenan en su instante, al milisegundo', async ({ page }) => {
    const { left, right, problems } = await mix(page, [segment('claqueta.mp4')], 4 * RATE);
    expect(problems).toEqual([]);
    expect(right).toEqual(left);
    for (const second of [1, 2, 3]) {
      expect(Math.abs(onset(left, second - 0.5) - second), `segundo ${second}`).toBeLessThan(0.002);
      expect(peak(left, second + 0.05, second + 0.15)).toBeGreaterThan(0.6);
      expect(peak(left, second + 0.3, second + 0.9)).toBeLessThan(0.02);
    }
    expect(pitch(left, 1.05, 1.15)).toBeCloseTo(1000, -2);
  });

  test('por bloques o empezando a medias, las muestras son idénticas', async ({ page }) => {
    const segments = [
      segment('claqueta.mp4', { start: S / 2, speed: 1.3, duration: 2 * S }),
      segment('tono-silencio.mp3', { duration: S / 2 }),
    ];
    const whole = await mix(page, segments, 2 * RATE);
    const blocks = await mix(page, segments, 2 * RATE, 4800);
    const tail = await mix(page, segments, RATE, 4800, RATE);
    const worst = (a: number[], b: number[]) =>
      a.reduce((max, value, i) => Math.max(max, Math.abs(value - (b[i] ?? 9))), 0);
    expect(worst(whole.left, blocks.left)).toBeLessThan(1e-4);
    // AAC rellena el ruido de los ataques con valores al azar: ahí nunca coincide del todo.
    expect(worst(whole.left.slice(RATE), tail.left)).toBeLessThan(0.02);
  });

  test('conservando el tono solo cambia el ritmo', async ({ page }) => {
    const segments = [segment('claqueta.mp4', { speed: 2, keepPitch: true, duration: 2 * S })];
    const { left, problems } = await mix(page, segments, 2 * RATE, 4800);
    expect(problems).toEqual([]);
    for (const second of [1, 2, 3]) {
      expect(Math.abs(onset(left, second / 2 - 0.25) - second / 2)).toBeLessThan(0.025);
    }
    expect(pitch(left, 0.52, 0.56)).toBeGreaterThan(900);
    expect(pitch(left, 0.52, 0.56)).toBeLessThan(1100);
  });

  test('con una curva de velocidad, cada pitido suena cuando le toca', async ({ page }) => {
    const ramp = [
      { at: 0, speed: 0.5 },
      { at: 2 * S, speed: 2 },
      { at: 4 * S, speed: 2 },
    ];
    for (const keepPitch of [true, false]) {
      const segments = [segment('claqueta.mp4', { ramp, keepPitch, duration: 3 * S })];
      const whole = await mix(page, segments, 3 * RATE, 4800);
      expect(whole.problems).toEqual([]);
      for (const second of [1, 2, 3]) {
        const expected = rampElapsed(ramp, second * S) / S;
        const heard = onset(whole.left, expected - 0.2);
        expect(Math.abs(heard - expected), `${second}, ${keepPitch}`).toBeLessThan(0.025);
      }
      // El pitido del segundo 3 del original va al doble: solo cambia de tono si se pide.
      const late = rampElapsed(ramp, 3 * S) / S;
      const heard = pitch(whole.left, late + 0.01, late + 0.07);
      expect(Math.abs(heard - (keepPitch ? 1000 : 2000))).toBeLessThan(120);
      // Partido en dos, el segundo tramo sigue exactamente donde va.
      const half = Math.round(rampSource(ramp, 1.2 * S));
      const parts = [
        segment('claqueta.mp4', { ramp, keepPitch, duration: 1.2 * S }),
        segment('claqueta.mp4', {
          ...{ clipId: 'b', ramp, keepPitch, sourceIn: half },
          ...{ start: 1.2 * S, duration: 1.8 * S },
        }),
      ];
      const split = await mix(page, parts, 3 * RATE, 4800);
      expect(Math.abs(onset(split.left, late - 0.2) - late)).toBeLessThan(0.025);
    }
  });

  test('velocidad, volumen y mezcla de frecuencias de muestreo', async ({ page }) => {
    // El MP3 está a 44,1 kHz: al pasar a 48 el tono no debe cambiar.
    const plain = await mix(page, [segment('tono-silencio.mp3', { duration: S })], RATE);
    expect(pitch(plain.left, 0.1, 0.4)).toBeCloseTo(440, -1);
    expect(peak(plain.left, 0.6, 0.95)).toBeLessThan(0.02);
    const fast = await mix(
      page,
      [segment('tono-silencio.mp3', { duration: S / 2, speed: 2 })],
      RATE,
    );
    expect(pitch(fast.left, 0.05, 0.2)).toBeCloseTo(880, -1.5);
    expect(peak(fast.left, 0.3, 1)).toBeLessThan(0.02);

    const ramp = [
      { time: 0, value: 0 },
      { time: S / 2, value: 1 },
    ];
    const faded = await mix(
      page,
      [segment('tono-silencio.mp3', { duration: S, gain: ramp })],
      RATE,
    );
    const full = peak(plain.left, 0.2, 0.3);
    expect(peak(faded.left, 0.24, 0.26) / full).toBeCloseTo(0.5, 1);
    expect(peak(faded.left, 0.04, 0.06) / full).toBeCloseTo(0.11, 1);
  });

  test('un archivo que falta no calla a los demás', async ({ page }) => {
    const segments = [segment('no-existe.mp3'), segment('claqueta.mp4')];
    const { left, problems } = await mix(page, segments, RATE / 5);
    expect(problems).toEqual([{ assetId: 'no-existe.mp3', reason: 'missing' }]);
    expect(peak(left, 0.05, 0.15)).toBeGreaterThan(0.6);
  });
});
