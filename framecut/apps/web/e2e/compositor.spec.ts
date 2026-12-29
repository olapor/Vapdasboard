import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  blendModeSchema,
  parseCube,
  DEFAULT_TEXT,
  IDENTITY_TRANSFORM,
  NEUTRAL_COLOR,
  neutralCurves,
  neutralFraming,
  transitionTypeSchema,
} from '@framecut/core';
import type { ClipLayer, FrameGraph, FrameLayer, TextStyle, TransitionType } from '@framecut/core';
import type { ComposeInput, TestImage } from './harness/page';
import { at, decode } from './harness/picture';
import type { Picture, Rgb } from './harness/picture';
import { openHarness } from './harness/open';

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'escritorio', 'No depende del tamaño de pantalla');
  await openHarness(page);
});

const WIDTH = 160;
const HEIGHT = 90;

const solid = (r: number, g: number, b: number, a = 255): TestImage => ({
  width: WIDTH,
  height: HEIGHT,
  pixels: [r, g, b, a],
});

interface LayerOptions {
  transform?: Partial<ClipLayer['transform']>;
  color?: Partial<ClipLayer['color']>;
  effects?: ClipLayer['effects'];
  framing?: Partial<ClipLayer['framing']>;
  curves?: Partial<ClipLayer['curves']>;
  lut?: ClipLayer['lut'];
  chroma?: ClipLayer['chroma'];
  blend?: ClipLayer['blend'];
}

const layer = (
  assetId: string,
  {
    transform,
    color,
    effects = [],
    framing,
    curves,
    lut,
    chroma = null,
    blend = 'normal',
  }: LayerOptions = {},
): ClipLayer => ({
  kind: 'clip',
  clipId: assetId,
  source: { kind: 'image', assetId },
  transform: { ...IDENTITY_TRANSFORM, ...transform },
  color: { ...NEUTRAL_COLOR, ...color },
  effects,
  framing: { ...neutralFraming(), ...framing },
  curves: { ...neutralCurves(), ...curves },
  lut,
  chroma,
  blend,
});

type LayerEffectType = ClipLayer['effects'][number]['type'];

const graph = (layers: FrameLayer[], background = '#000000'): FrameGraph => ({
  width: 1920,
  height: 1080,
  background,
  layers,
});

const compose = async (
  page: Page,
  input: Partial<ComposeInput> & Pick<ComposeInput, 'graph'>,
): Promise<Picture> =>
  decode(
    await page.evaluate((value) => window.harness.compose(value), {
      images: {},
      width: WIDTH,
      height: HEIGHT,
      ...input,
    }),
  );

const near = ([r, g, b]: Rgb, tolerance = 1) => [
  expect.closeTo(r, -Math.log10(tolerance * 2)),
  expect.closeTo(g, -Math.log10(tolerance * 2)),
  expect.closeTo(b, -Math.log10(tolerance * 2)),
];

const RED = solid(255, 0, 0);
const BLUE = solid(0, 0, 255);
const GREY = solid(128, 128, 128);

test('sin cambios, cada píxel sale idéntico', async ({ page }) => {
  const pixels = Array.from({ length: WIDTH * HEIGHT * 4 }, (_, i) =>
    i % 4 === 3 ? 255 : (i * 7919) % 256,
  );
  const noise = { width: WIDTH, height: HEIGHT, pixels };
  const plain = await compose(page, { graph: graph([layer('ruido')]), images: { ruido: noise } });
  expect([...plain.data]).toEqual(pixels);
  // Un efecto a cero tampoco altera nada.
  const idle = layer('ruido', { effects: [{ type: 'blur', amount: 0 }] });
  const untouched = await compose(page, { graph: graph([idle]), images: { ruido: noise } });
  expect([...untouched.data]).toEqual(pixels);
});

test('colocación: encaje, desplazamiento, escala, giro, opacidad y orden', async ({ page }) => {
  // Cuatro cuadrantes: rojo, verde / azul, blanco.
  const quadrants: TestImage = {
    width: 2,
    height: 2,
    pixels: [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255],
  };
  const images = { cuatro: quadrants, rojo: RED, azul: BLUE };
  const show = async (layers: FrameLayer[], background?: string) =>
    compose(page, { graph: graph(layers, background), images });

  const fitted = await show([layer('cuatro')], '#204060');
  expect(at(fitted, 0.02, 0.5)).toEqual([32, 64, 96]); // Fondo a los lados.
  expect(at(fitted, 0.25, 0.05)).toEqual([255, 0, 0]);
  expect(at(fitted, 0.75, 0.95)).toEqual([255, 255, 255]);

  const turned = await show([layer('cuatro', { transform: { rotation: 90 } })]);
  expect(at(turned, 0.75, 0.05)).toEqual([255, 0, 0]);
  expect(at(turned, 0.25, 0.05)).toEqual([0, 0, 255]);

  const moved = await show([layer('rojo', { transform: { scale: 0.5, x: 0.25, y: -0.25 } })]);
  expect(at(moved, 0.75, 0.25)).toEqual([255, 0, 0]);
  expect(at(moved, 0.51, 0.02)).toEqual([255, 0, 0]);
  expect(at(moved, 0.48, 0.25)).toEqual([0, 0, 0]);
  expect(at(moved, 0.75, 0.53)).toEqual([0, 0, 0]);

  const half = await show([layer('rojo'), layer('azul', { transform: { opacity: 0.5 } })]);
  expect(at(half, 0.5, 0.5)).toEqual(near([127.5, 0, 127.5]));
  expect(at(await show([layer('rojo'), layer('azul')]), 0.5, 0.5)).toEqual([0, 0, 255]);
  expect(at(await show([layer('azul'), layer('rojo')]), 0.5, 0.5)).toEqual([255, 0, 0]);
});

test('al reducir una imagen, el detalle fino se promedia en vez de parpadear', async ({ page }) => {
  // Líneas verticales de un píxel, blancas y negras: sin promediar, la reducción daría
  // blanco o negro puros (una diferencia de 255) según dónde cayera cada píxel.
  for (const factor of [2, 3, 7]) {
    const [width, height] = [WIDTH * factor, HEIGHT * factor];
    const pixels = Array.from({ length: width * 4 }, (_, i) =>
      i % 4 === 3 || Math.floor(i / 4) % 2 === 0 ? 255 : 0,
    );
    const picture = await compose(page, {
      graph: graph([layer('lineas')]),
      images: { lineas: { width, height, pixels } },
    });
    const inner = Array.from({ length: 50 }, (_, i) => at(picture, 0.2 + i / 100, 0.5)[0]);
    const spread = Math.max(...inner) - Math.min(...inner);
    expect(spread, `reducción ${factor}`).toBeLessThan(140);
    expect(inner.reduce((a, b) => a + b, 0) / inner.length).toBeCloseTo(127.5, -1.5);
  }
});

test('la transparencia de una imagen se mezcla sin bordes oscuros', async ({ page }) => {
  const images = { velo: solid(255, 0, 0, 128), borde: { ...solid(0, 0, 0), width: 2, height: 1 } };
  images.borde.pixels = [255, 255, 255, 255, 0, 0, 0, 0];
  const white = '#ffffff';
  const veil = await compose(page, { graph: graph([layer('velo')], white), images });
  expect(at(veil, 0.5, 0.5)).toEqual(near([255, 127, 127]));
  // De blanco opaco a transparente, sobre blanco: todo debe seguir blanco.
  const edge = await compose(page, { graph: graph([layer('borde')], white), images });
  expect(Math.min(...edge.data)).toBeGreaterThanOrEqual(254);
  // También a través de un efecto y de una transición.
  const blurred = layer('borde', { effects: [{ type: 'blur', amount: 0.5 }] });
  const soft = await compose(page, { graph: graph([blurred], white), images });
  expect(Math.min(...soft.data)).toBeGreaterThanOrEqual(253);
});

test('un vídeo grabado con giro se ve derecho', async ({ page }) => {
  // Fila superior guardada: rojo, verde. Al girar 90°, el rojo queda arriba a la derecha.
  const pixels = [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255];
  const corners: Record<number, Rgb> = {
    0: [255, 0, 0],
    90: [0, 0, 255],
    180: [255, 255, 255],
    270: [0, 255, 0],
  };
  for (const rotation of [0, 90, 180, 270] as const) {
    const images = { movil: { width: 2, height: 2, pixels, rotation } };
    const picture = await compose(page, { graph: graph([layer('movil')]), images });
    expect(at(picture, 0.25, 0.05), `${rotation}°`).toEqual(corners[rotation]);
  }
});

test('ajustes de color', async ({ page }) => {
  const adjust = async (image: TestImage, color: NonNullable<LayerOptions['color']>) => {
    const input = { graph: graph([layer('a', { color })]), images: { a: image } };
    return at(await compose(page, input), 0.5, 0.5);
  };
  const grey = (value: number) => near([value, value, value]);
  // Medio punto de exposición es un paso: el doble de luz.
  expect(await adjust(GREY, { exposure: 0.5 })).toEqual(grey(175.6));
  expect(await adjust(GREY, { exposure: -0.5 })).toEqual(grey(92.4));
  expect(await adjust(solid(192, 64, 128), { contrast: 0.5 })).toEqual(
    near([224.25, 32.25, 128.25]),
  );
  expect(await adjust(solid(192, 64, 0), { contrast: -1 })).toEqual(grey(127.5));
  expect(await adjust(RED, { saturation: -1 })).toEqual(grey(54.2));
  expect(await adjust(solid(192, 128, 128), { saturation: 1 })).toEqual(
    near([242.4, 114.4, 114.4]),
  );

  const [warmR, warmG, warmB] = await adjust(GREY, { temperature: 1 });
  expect(warmG).toBe(128);
  expect(warmR).toBeGreaterThan(145);
  expect(warmB).toBeLessThan(112);
  const [coldR, , coldB] = await adjust(GREY, { temperature: -1 });
  expect([coldR, coldB]).toEqual([warmB, warmR]);
  const [magentaR, magentaG] = await adjust(GREY, { tint: 1 });
  expect(magentaG).toBeLessThan(112);
  expect(magentaR).toBeGreaterThan(132);
  const [, greenG] = await adjust(GREY, { tint: -1 });
  expect(greenG).toBeGreaterThan(145);
});

test.describe('efectos', () => {
  const HALVES: TestImage = {
    width: WIDTH,
    height: HEIGHT,
    pixels: Array.from({ length: WIDTH * HEIGHT }, (_, i) =>
      i % WIDTH < WIDTH / 2 ? [255, 255, 255, 255] : [0, 0, 0, 255],
    ).flat(),
  };

  test('desenfoque: suaviza, no oscurece los bordes y no depende del tamaño', async ({ page }) => {
    const input = (amount: number) => ({
      graph: graph([layer('m', { effects: [{ type: 'blur' as const, amount }] })]),
      images: { m: HALVES },
    });
    const small = await compose(page, input(1));
    const large = await compose(page, { ...input(1), width: WIDTH * 6, height: HEIGHT * 6 });
    for (const picture of [small, large]) {
      expect(at(picture, 0.5, 0.5)[0]).toBeGreaterThan(110);
      expect(at(picture, 0.5, 0.5)[0]).toBeLessThan(145);
      expect(at(picture, 0.005, 0.01)[0]).toBeGreaterThan(252);
      expect(at(picture, 0.995, 0.5)[0]).toBeLessThan(3);
    }
    for (const x of [0.44, 0.47, 0.53, 0.56]) {
      expect(Math.abs(at(small, x, 0.5)[0] - at(large, x, 0.5)[0]), `x=${x}`).toBeLessThan(14);
    }
    const light = await compose(page, input(0.2));
    expect(at(light, 0.47, 0.5)[0]).toBeGreaterThan(at(small, 0.47, 0.5)[0]);
  });

  test('viñeta: oscurece las esquinas y respeta el centro', async ({ page }) => {
    const show = (amount: number) =>
      compose(page, {
        graph: graph([layer('g', { effects: [{ type: 'vignette', amount }] })]),
        images: { g: GREY },
      });
    const full = await show(1);
    expect(at(full, 0.5, 0.5)).toEqual([128, 128, 128]);
    expect(at(full, 0, 0)[0]).toBeLessThan(3);
    expect(at(full, 0.999, 0.999)[0]).toBeLessThan(3);
    expect(at(await show(0.5), 0, 0)).toEqual(near([64, 64, 64], 2));
  });

  test('monocromo', async ({ page }) => {
    const show = async (amount: number) => {
      const effects = [{ type: 'monochrome' as const, amount }];
      const picture = await compose(page, {
        graph: graph([layer('r', { effects })]),
        images: { r: RED },
      });
      return at(picture, 0.5, 0.5);
    };
    expect(await show(1)).toEqual(near([54, 54, 54]));
    expect(await show(0.5)).toEqual(near([154.6, 27, 27]));
  });

  test('grano: repetible, cambia con el tiempo y se parece a cualquier tamaño', async ({
    page,
  }) => {
    const show = (time: number, size = 1, amount = 1) =>
      compose(page, {
        graph: graph([layer('g', { effects: [{ type: 'grain', amount }] })]),
        images: { g: GREY },
        width: 240 * size,
        height: 135 * size,
        time,
      });
    const reds = ({ data }: Picture) => [...data].filter((_, i) => i % 4 === 0);
    const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
    const deviation = (values: number[]) => {
      const m = mean(values);
      return Math.sqrt(mean(values.map((v) => (v - m) ** 2)));
    };
    const first = await show(0);
    expect((await show(0)).data).toEqual(first.data);
    const frame60 = 705_600_000 / 60;
    expect((await show(frame60)).data).not.toEqual(first.data);
    expect(mean(reds(first))).toBeGreaterThan(125);
    expect(mean(reds(first))).toBeLessThan(131);
    expect(deviation(reds(first))).toBeGreaterThan(8);
    expect(deviation(reds(await show(0, 1, 0.25)))).toBeLessThan(deviation(reds(first)) / 3);
    // Al triple de tamaño, el mismo grano en el mismo sitio: el centro de cada píxel coincide.
    const large = await show(0, 3);
    for (let i = 0; i < 100; i++) {
      const [x, y] = [(i * 37) % 240, (i * 53) % 135];
      const [red] = at(large, (3 * x + 1.5) / 720, (3 * y + 1.5) / 405);
      expect(Math.abs(red - at(first, (x + 0.5) / 240, (y + 0.5) / 135)[0])).toBeLessThan(3);
    }
  });

  test('se encadenan en orden y siguen a la capa', async ({ page }) => {
    const both = layer('r', {
      transform: { scale: 0.5, x: -0.25, opacity: 0.5 },
      effects: [
        { type: 'monochrome', amount: 1 },
        { type: 'vignette', amount: 1 },
      ],
    });
    const picture = await compose(page, { graph: graph([both]), images: { r: RED } });
    expect(at(picture, 0.25, 0.5)).toEqual(near([27, 27, 27], 2));
    expect(at(picture, 0.01, 0.26)[0]).toBeLessThan(4);
    expect(at(picture, 0.75, 0.5)).toEqual([0, 0, 0]);
  });
});

test('transiciones', async ({ page }) => {
  const show = async (type: TransitionType, progress: number) => {
    const picture = await compose(page, {
      graph: graph(
        [{ kind: 'transition', type, progress, from: layer('rojo'), to: layer('azul') }],
        '#00ff00',
      ),
      images: { rojo: RED, azul: BLUE },
    });
    return [0.1, 0.45, 0.55, 0.9].map((x) => at(picture, x, 0.5));
  };
  const all = (color: Rgb) => [color, color, color, color].map((c) => near(c));
  const red: Rgb = [255, 0, 0];
  const blue: Rgb = [0, 0, 255];
  for (const type of transitionTypeSchema.options) {
    expect(await show(type, 0), type).toEqual(all(red));
    expect(await show(type, 1), type).toEqual(all(blue));
  }
  expect(await show('dissolve', 0.25)).toEqual(all([191, 0, 64]));
  expect(await show('dip-to-black', 0.25)).toEqual(all([127.5, 0, 0]));
  expect(await show('dip-to-black', 0.5)).toEqual(all([0, 0, 0]));
  expect(await show('dip-to-black', 0.75)).toEqual(all([0, 0, 127.5]));
  // Hacia la izquierda: lo nuevo aparece por la derecha.
  expect(await show('wipe-left', 0.5)).toEqual([red, red, blue, blue]);
  expect(await show('slide-left', 0.5)).toEqual([red, red, blue, blue]);
  for (const type of ['wipe-right', 'slide-right', 'cover-right'] as const) {
    expect(await show(type, 0.5), type).toEqual([blue, blue, red, red]);
  }
  expect(await show('cover-left', 0.3)).toEqual([red, red, red, blue]);
  expect(await show('dip-to-white', 0.5)).toEqual(all([255, 255, 255]));
  expect(await show('circle', 0.5)).toEqual([red, blue, blue, red]);
  // El reloj avanza hacia la derecha desde arriba.
  expect(await show('clock', 0.5)).toEqual([red, red, blue, blue]);
  expect(await show('zoom', 0.5)).toEqual(all([127.5, 0, 127.5]));

  // Deslizar mueve las imágenes; la cortinilla las destapa sin moverlas.
  const ramp: TestImage = {
    ...solid(0, 0, 0),
    pixels: Array.from({ length: WIDTH * HEIGHT }, (_, i) => [i % WIDTH, 0, 0, 255]).flat(),
  };
  const shown = async (type: TransitionType) =>
    at(
      await compose(page, {
        graph: graph([
          { kind: 'transition', type, progress: 0.25, from: layer('r'), to: layer('azul') },
        ]),
        images: { r: ramp, azul: BLUE },
      }),
      0.5,
      0.5,
    )[0];
  expect(await shown('wipe-left')).toBe(80);
  expect(await shown('slide-left')).toBe(120);
});

test.describe('texto', () => {
  const text = (style: Partial<TextStyle>, options: LayerOptions = {}, reveal = 1): ClipLayer => ({
    ...layer('t', options),
    source: {
      kind: 'text',
      text: { ...DEFAULT_TEXT, content: 'Hola', size: 0.2, ...style },
      reveal,
    },
  });
  const show = (page: Page, source: ClipLayer, scale = 1) =>
    compose(page, { graph: graph([source]), width: 640 * scale, height: 360 * scale });

  /** Rectángulo que ocupa lo dibujado, en fracciones, y parte de él que está pintada. */
  function bounds({ width, height, data }: Picture, from = 0, to = 1) {
    let [left, top, right, bottom, ink] = [width, height, 0, 0, 0];
    for (let y = Math.floor(from * height); y < Math.floor(to * height); y++) {
      for (let x = 0; x < width; x++) {
        const value = data[(y * width + x) * 4] ?? 0;
        if (value < 64) continue;
        ink += value / 255;
        [left, right] = [Math.min(left, x), Math.max(right, x + 1)];
        [top, bottom] = [Math.min(top, y), Math.max(bottom, y + 1)];
      }
    }
    return {
      left: left / width,
      right: right / width,
      top: top / height,
      bottom: bottom / height,
      ink: ink / (width * height),
    };
  }

  test('centrado, y con el mismo aspecto a otro tamaño', async ({ page }) => {
    const small = bounds(await show(page, text({})));
    expect((small.left + small.right) / 2).toBeCloseTo(0.5, 1);
    expect((small.top + small.bottom) / 2).toBeCloseTo(0.5, 1);
    const large = bounds(await show(page, text({}), 3));
    for (const key of ['left', 'right', 'top', 'bottom'] as const) {
      expect(Math.abs(small[key] - large[key]), key).toBeLessThan(0.006);
    }
    expect(Math.abs(small.ink / large.ink - 1)).toBeLessThan(0.05);
  });

  test('peso, tamaño, familia y color', async ({ page }) => {
    const bold = bounds(await show(page, text({ font: 'serif' })));
    const regular = bounds(await show(page, text({ font: 'serif', weight: 400 })));
    expect(bold.ink).toBeGreaterThan(regular.ink * 1.1);
    const half = bounds(await show(page, text({ font: 'serif', size: 0.1 })));
    expect((bold.bottom - bold.top) / (half.bottom - half.top)).toBeCloseTo(2, 0);
    // En la monoespaciada, todas las letras miden lo mismo.
    const width = async (font: TextStyle['font'], content: string) => {
      const { left, right } = bounds(await show(page, text({ font, content })));
      return right - left;
    };
    expect(await width('mono', 'HiiiH')).toBeCloseTo(await width('mono', 'HWWWH'), 2);
    expect(await width('serif', 'HiiiH')).toBeLessThan((await width('serif', 'HWWWH')) * 0.8);
    const picture = await show(page, text({ content: '█', color: '#ff8000', size: 0.5 }));
    expect(at(picture, 0.5, 0.5)).toEqual([255, 128, 0]);
  });

  test('líneas, alineación, salto automático y caja', async ({ page }) => {
    const lines = (align: TextStyle['align']) => text({ content: 'HHHHHH\nH', align, size: 0.15 });
    const second = async (align: TextStyle['align']) =>
      bounds(await show(page, lines(align)), 0.52, 0.8);
    const first = bounds(await show(page, lines('left')), 0.2, 0.48);
    const [left, center, right] = [
      await second('left'),
      await second('center'),
      await second('right'),
    ];
    expect(left.left).toBeCloseTo(first.left, 2);
    expect((center.left + center.right) / 2).toBeCloseTo(0.5, 1);
    expect(right.right).toBeCloseTo(first.right, 2);

    const long = bounds(await show(page, text({ content: 'palabra '.repeat(8).trim() })));
    expect(long.left).toBeGreaterThan(0.04);
    expect(long.right).toBeLessThan(0.96);
    expect(long.bottom - long.top).toBeGreaterThan(0.3);

    const boxed = await show(page, text({ color: '#000000', box: '#ff0000' }));
    const box = bounds(boxed);
    expect(box.bottom - box.top).toBeCloseTo(0.2 * 1.5, 1);
    expect(at(boxed, box.left + 0.01, 0.5)).toEqual([255, 0, 0]);
  });

  test('obedece a la transformación y a los efectos', async ({ page }) => {
    const still = bounds(await show(page, text({})));
    const moved = bounds(await show(page, text({}, { transform: { x: 0.2, y: 0.3 } })));
    expect(moved.left - still.left).toBeCloseTo(0.2, 2);
    expect(moved.top - still.top).toBeCloseTo(0.3, 2);
    const double = bounds(await show(page, text({}, { transform: { scale: 2 } })));
    expect((double.right - double.left) / (still.right - still.left)).toBeCloseTo(2, 1);
    const blurred = await show(page, text({}, { effects: [{ type: 'blur', amount: 0.3 }] }));
    expect(bounds(blurred).left).toBeLessThan(still.left);
  });

  test('contorno, sombra, espaciado, interlineado, cursiva y caja', async ({ page }) => {
    const still = bounds(await show(page, text({})));
    const outlined = await show(
      page,
      text({ color: '#000000', outline: { color: '#ffffff', width: 0.1 } }),
    );
    expect(bounds(outlined).left).toBeLessThan(still.left);
    const shadow = { color: '#ffffff', opacity: 1, blur: 0, distance: 0.2, angle: 90 };
    const shaded = bounds(await show(page, text({ color: '#000000', shadow })));
    // A 90° cae hacia abajo: 0,2 alturas de una letra de 0,2.
    expect(shaded.bottom - still.bottom).toBeCloseTo(0.04, 2);
    expect(Math.abs(shaded.left - still.left)).toBeLessThan(0.01);

    const wide = bounds(await show(page, text({ letterSpacing: 0.5 })));
    // Tres huecos entre cuatro letras, y el texto sigue centrado.
    const grown = wide.right - wide.left - (still.right - still.left);
    expect(grown).toBeCloseTo((3 * 0.5 * 0.2 * 9) / 16, 2);
    expect((wide.left + wide.right) / 2).toBeCloseTo((still.left + still.right) / 2, 2);

    const height = async (lineHeight: number) => {
      const { top, bottom } = bounds(
        await show(page, text({ content: 'H\nH', size: 0.1, lineHeight })),
      );
      return bottom - top;
    };
    expect((await height(2)) - (await height(1))).toBeCloseTo(0.1, 2);

    const slanted = bounds(await show(page, text({ font: 'serif', italic: true })));
    expect(slanted.ink).not.toBe(bounds(await show(page, text({ font: 'serif' }))).ink);

    const box = { color: '#000000', box: '#ffffff', boxOpacity: 0.5 };
    const square = await show(page, text(box));
    const { left, top } = bounds(square);
    expect(at(square, left + 0.005, 0.5)).toEqual(near([128, 128, 128]));
    const round = await show(page, text({ ...box, boxRadius: 1 }));
    expect(at(square, left + 0.005, top + 0.01)[0]).toBeGreaterThan(100);
    expect(at(round, left + 0.005, top + 0.01)[0]).toBe(0);
  });

  test('al escribirse, cada letra aparece en su sitio definitivo', async ({ page }) => {
    const whole = bounds(await show(page, text({ content: 'HHHH' })));
    const half = bounds(await show(page, text({ content: 'HHHH' }, {}, 0.5)));
    expect(half.left).toBe(whole.left);
    expect(half.right).toBeLessThan(0.51);
    expect(bounds(await show(page, text({ content: 'HHHH' }, {}, 0))).ink).toBe(0);
  });
});

test('encuadre: llenar, deformar, recortar, voltear y redondear', async ({ page }) => {
  // Cuatro franjas verticales en una imagen cuadrada: roja, verde, azul y blanca.
  const stripes: TestImage = {
    width: 4,
    height: 4,
    pixels: Array.from({ length: 4 }, () => [
      ...[255, 0, 0, 255],
      ...[0, 255, 0, 255],
      ...[0, 0, 255, 255],
      ...[255, 255, 255, 255],
    ]).flat(),
  };
  const show = (framing: Partial<ClipLayer['framing']>, image = stripes) =>
    compose(page, { graph: graph([layer('f', { framing })]), images: { f: image } });
  const black: Rgb = [0, 0, 0];

  expect(at(await show({}), 0.05, 0.5)).toEqual(black);
  const cover = await show({ fit: 'cover' });
  expect(at(cover, 0.05, 0.05)).toEqual([255, 0, 0]);
  expect(at(cover, 0.95, 0.95)).toEqual([255, 255, 255]);
  const stretched = await show({ fit: 'stretch', flipX: true });
  expect(at(stretched, 0.05, 0.5)).toEqual([255, 255, 255]);
  expect(at(stretched, 0.95, 0.5)).toEqual([255, 0, 0]);

  // Recortar por la izquierda quita lo que se ve a la izquierda, también con la imagen volteada.
  const crop = { left: 0.5, top: 0, right: 0, bottom: 0 };
  expect(at(await show({ fit: 'stretch', crop }), 0.1, 0.5)).toEqual([0, 0, 255]);
  expect(at(await show({ fit: 'stretch', crop, flipX: true }), 0.1, 0.5)).toEqual([0, 255, 0]);
  // Ajustada, la mitad de un cuadrado ocupa la mitad del ancho que antes.
  const half = await show({ crop });
  expect(at(half, 0.35, 0.5)).toEqual([0, 0, 0]);
  expect(at(half, 0.38, 0.5)[2]).toBeGreaterThan(200);

  const rounded = await show({ radius: 1 }, solid(0, 255, 0));
  expect(at(rounded, 0.01, 0.02)).toEqual(black);
  expect(at(rounded, 0.99, 0.98)).toEqual(black);
  expect(at(rounded, 0.02, 0.5)).toEqual([0, 255, 0]);
  expect(at(rounded, 0.5, 0.01)).toEqual([0, 255, 0]);
});

test('croma: quita el fondo, conserva la figura y limpia su borde', async ({ page }) => {
  const chroma = { color: '#00b140', tolerance: 0.35, softness: 0.15, spill: 1 };
  const show = async (pixels: Rgb, options: LayerOptions = { chroma }) =>
    at(
      await compose(page, {
        graph: graph([layer('i', options)], '#ff00ff'),
        images: { i: solid(...pixels) },
      }),
      0.5,
      0.5,
    );
  const background: Rgb = [255, 0, 255];
  expect(await show([0, 177, 64])).toEqual(background);
  // El mismo verde en sombra también desaparece.
  expect(await show([10, 140, 55])).toEqual(background);
  for (const kept of [
    [200, 150, 125],
    [128, 128, 128],
    [255, 255, 255],
    [30, 60, 200],
  ] as Rgb[]) {
    expect(await show(kept), kept.join()).toEqual(near(kept, 3));
  }
  // Un gris con reflejo verde pierde el tinte, pero no se vuelve transparente del todo.
  const [r, g, b] = await show([110, 150, 115], { chroma: { ...chroma, tolerance: 0 } });
  expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(12);
});

test('modos de fusión', async ({ page }) => {
  const show = async (blend: ClipLayer['blend'], opacity = 1) =>
    at(
      await compose(page, {
        graph: graph([layer('abajo'), layer('arriba', { blend, transform: { opacity } })]),
        images: { abajo: solid(200, 100, 0), arriba: solid(100, 200, 50) },
      }),
      0.5,
      0.5,
    );
  const expected: Record<ClipLayer['blend'], Rgb> = {
    normal: [100, 200, 50],
    multiply: [78, 78, 0],
    darken: [100, 100, 0],
    'color-burn': [115, 57, 0],
    screen: [222, 222, 50],
    lighten: [200, 200, 50],
    add: [255, 255, 50],
    'color-dodge': [255, 255, 0],
    overlay: [188, 157, 0],
    'soft-light': [191, 135, 0],
    'hard-light': [157, 188, 0],
    difference: [100, 100, 50],
  };
  for (const blend of blendModeSchema.options) {
    expect(await show(blend), blend).toEqual(near(expected[blend], 2));
  }
  expect(await show('multiply', 0.5)).toEqual(near([139, 89, 0], 2));

  // Con una fusión en otra capa, las normales siguen saliendo idénticas.
  const pixels = Array.from({ length: WIDTH * HEIGHT * 4 }, (_, i) =>
    i % 4 === 3 ? 255 : (i * 7919) % 256,
  );
  const picture = await compose(page, {
    graph: graph([layer('ruido'), layer('nada', { blend: 'screen' })]),
    images: { ruido: { width: WIDTH, height: HEIGHT, pixels }, nada: solid(0, 0, 0) },
  });
  expect([...picture.data]).toEqual(pixels);

  // En una transición se pasa de un modo a otro.
  const between = await compose(page, {
    graph: graph([
      layer('abajo'),
      {
        kind: 'transition',
        type: 'dissolve',
        progress: 0.5,
        from: layer('arriba'),
        to: layer('arriba', { blend: 'multiply' }),
      },
    ]),
    images: { abajo: solid(200, 100, 0), arriba: solid(100, 200, 50) },
  });
  expect(at(between, 0.5, 0.5)).toEqual(near([89, 139, 25], 2));
});

test('altas luces, sombras y curvas', async ({ page }) => {
  const show = async (value: number, options: LayerOptions) =>
    at(
      await compose(page, {
        graph: graph([layer('g', options)]),
        images: { g: solid(value, value, value) },
      }),
      0.5,
      0.5,
    )[0];
  for (const sign of [1, -1]) {
    const shadows = { color: { shadows: sign } };
    expect(sign * ((await show(50, shadows)) - 50)).toBeGreaterThan(15);
    expect(Math.abs((await show(220, shadows)) - 220)).toBeLessThan(3);
    const highlights = { color: { highlights: sign } };
    expect(sign * ((await show(205, highlights)) - 205)).toBeGreaterThan(15);
    expect(Math.abs((await show(35, highlights)) - 35)).toBeLessThan(3);
    for (const end of [0, 255]) {
      expect(await show(end, { color: { shadows: sign, highlights: sign } })).toBe(end);
    }
  }
  const invert = [
    { x: 0, y: 1 },
    { x: 1, y: 0 },
  ];
  const inverted = await compose(page, {
    graph: graph([layer('c', { curves: { red: invert } })]),
    images: { c: solid(200, 90, 30) },
  });
  expect(at(inverted, 0.5, 0.5)).toEqual(near([55, 90, 30]));
  expect(await show(80, { curves: { master: invert, green: invert } })).toBe(175);
});

test('efectos nuevos', async ({ page }) => {
  const split: TestImage = {
    ...solid(0, 0, 0),
    pixels: Array.from({ length: WIDTH * HEIGHT }, (_, i) =>
      i % WIDTH < WIDTH / 2 ? [60, 60, 60, 255] : [180, 180, 180, 255],
    ).flat(),
  };
  const show = (type: LayerEffectType, amount: number, image: TestImage = split, time = 0) =>
    compose(page, {
      graph: graph([layer('i', { effects: [{ type, amount }] })]),
      images: { i: image },
      time,
    });
  const row = (picture: Picture) =>
    Array.from({ length: WIDTH }, (_, x) => at(picture, (x + 0.5) / WIDTH, 0.5));

  const sharp = row(await show('sharpen', 1));
  expect(sharp[WIDTH / 2 - 1]?.[0]).toBeLessThan(40);
  expect(sharp[WIDTH / 2]?.[0]).toBeGreaterThan(200);
  expect(sharp[10]).toEqual([60, 60, 60]);

  const glow = row(await show('glow', 1));
  expect(glow[WIDTH - 10]?.[0]).toBeGreaterThan(200);

  // Celdas grandes: dentro de cada una, todo el color es el mismo.
  const pixels = Array.from({ length: WIDTH * HEIGHT * 4 }, (_, i) =>
    i % 4 === 3 ? 255 : (i * 7919) % 256,
  );
  const noise = { width: WIDTH, height: HEIGHT, pixels };
  const colors = new Set(row(await show('pixelate', 1, noise)).map(String));
  expect(colors.size).toBeLessThan(20);
  expect(colors.size).toBeGreaterThan(5);

  const lens = row(await show('aberration', 1, solid(255, 255, 255)));
  expect(lens[WIDTH / 2]).toEqual([255, 255, 255]);

  const second = 705_600_000;
  const glitch = async (time: number) => (await show('glitch', 1, split, time)).data;
  expect([...(await glitch(0))]).toEqual([...(await glitch(second / 25))]);
  expect([...(await glitch(0))]).not.toEqual([...(await glitch(second))]);
});

test('el fondo desenfocado llena lo que el vídeo deja vacío, sin tocar la imagen', async ({
  page,
}) => {
  const picture = await compose(page, {
    graph: graph([layer('i', { effects: [{ type: 'backdrop', amount: 0.5 }] })]),
    images: { i: { width: 90, height: 160, pixels: [40, 160, 220, 255] } },
  });
  expect(at(picture, 0.02, 0.5)).toEqual(near([40, 160, 220], 2));
  expect(at(picture, 0.5, 0.5)).toEqual([40, 160, 220]);
});

test('si se pierde el contexto gráfico, avisa y vuelve a dibujar', async ({ page }) => {
  const { events, picture } = await page.evaluate(
    (input) => window.harness.composeAcrossLoss(input),
    { graph: graph([layer('rojo')]), images: { rojo: RED }, width: WIDTH, height: HEIGHT },
  );
  expect(events).toEqual(['context-lost', 'perdido', 'recuperado']);
  expect(at(decode(picture), 0.5, 0.5)).toEqual([255, 0, 0]);
});

test('una tabla de color cambia los tonos, a medias si se pide', async ({ page }) => {
  // Cambia el rojo por el azul y baja el verde a la mitad.
  const corners = Array.from({ length: 8 }, (_, i) => [i >> 2, ((i >> 1) & 1) * 0.5, i & 1]);
  const cube = parseCube(`LUT_3D_SIZE 2\n${corners.map((color) => color.join(' ')).join('\n')}`);
  if (typeof cube === 'string') throw new Error(cube);
  const table = { id: 'cambio', name: 'cambio', ...cube };
  const images = { c: solid(200, 100, 40), rojo: RED };
  const show = async (layers: FrameLayer[]) =>
    at(await compose(page, { graph: graph(layers), images }), 0.5, 0.5);
  expect(await show([layer('c', { lut: { table, amount: 1 } })])).toEqual(near([40, 50, 200]));
  expect(await show([layer('c', { lut: { table, amount: 0.5 } })])).toEqual(near([120, 75, 120]));
  // La capa siguiente, sin tabla, no hereda la de antes.
  expect(await show([layer('c', { lut: { table, amount: 1 } }), layer('rojo')])).toEqual([
    255, 0, 0,
  ]);
});
