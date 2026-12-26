import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createProject, openInspector, openTab } from './helpers';
import { control, monitor, pixel, seek, withClips } from './monitor-helpers';
import type { Rgb } from './monitor-helpers';
import { envelope, listen } from './sound';

/** Lo que se edita en el inspector y la timeline, comprobado en los píxeles y en el sonido. */

const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });

async function write(page: Page, name: string, value: string) {
  await field(page, name).fill(value);
  await field(page, name).press('Enter');
}

async function goTo(page: Page, time: string) {
  await openTab(page, 'Timeline');
  await seek(page, time);
}

async function inspect(page: Page, name: string) {
  await openTab(page, 'Timeline');
  await page
    .locator('[data-clip-id]')
    .getByRole('button', { name })
    .first()
    .click({ position: { x: 30, y: 8 } });
  await openInspector(page);
}

async function addTransition(page: Page, type: string) {
  await openTab(page, 'Timeline');
  await page.getByRole('button', { name: /^Añadir transición/ }).click();
  await page.getByRole('menuitem', { name: type }).click();
}

/** Espera a que el color sea el esperado, con margen para la compresión del vídeo. */
async function expectPixel(page: Page, expected: Rgb, [x, y]: [number, number] = [0.5, 0.5]) {
  await expect
    .poll(
      async () => {
        const color = await pixel(page, x, y);
        const near = color.every((value, i) => Math.abs(value - (expected[i] ?? 0)) <= 14);
        return near ? 'igual' : color.join();
      },
      { message: `Color en ${x}, ${y}; se espera ${expected.join()}`, timeout: 6000 },
    )
    .toBe('igual');
}

const ORANGE: Rgb = [255, 165, 0];
const RED: Rgb = [254, 0, 0];
const GREEN: Rgb = [0, 255, 1];

/** Rectángulo, en fracciones del lienzo, que ocupan los píxeles claros. */
const brightBox = (page: Page) =>
  monitor(page)
    .locator('canvas')
    .evaluate((canvas: HTMLCanvasElement) => {
      const { width, height } = canvas;
      const copy = new OffscreenCanvas(width, height).getContext('2d')!;
      copy.drawImage(canvas, 0, 0);
      const { data } = copy.getImageData(0, 0, width, height);
      const box = { left: 1, right: 0, top: 1, bottom: 0 };
      for (let i = 0; i < width * height; i++) {
        if ((data[i * 4] ?? 0) < 128) continue;
        const [x, y] = [(i % width) / width, Math.floor(i / width) / height];
        box.left = Math.min(box.left, x);
        box.right = Math.max(box.right, x);
        box.top = Math.min(box.top, y);
        box.bottom = Math.max(box.bottom, y);
      }
      return box;
    });

test('un título se ve en su sitio y con su letra', async ({ page }) => {
  await createProject(page, 'Títulos');
  await openTab(page, 'Timeline');
  await page.getByRole('button', { name: 'Añadir pista o texto' }).click();
  await page.getByRole('menuitem', { name: 'Título', exact: true }).click();
  await expect.poll(async () => (await brightBox(page)).right).toBeGreaterThan(0.5);
  const centered = await brightBox(page);
  expect((centered.left + centered.right) / 2).toBeCloseTo(0.5, 1.7);
  expect((centered.top + centered.bottom) / 2).toBeCloseTo(0.5, 1);

  // El dibujo lo hace un Worker, que no hereda las fuentes de la página.
  const fonts = await Promise.all(
    page
      .workers()
      .map((worker) =>
        worker.evaluate(() =>
          [...(self as unknown as { fonts: FontFaceSet }).fonts].map((font) => font.status),
        ),
      ),
  );
  expect(fonts.flat()).toContain('loaded');

  await openInspector(page);
  await write(page, 'Posición X (%)', '20');
  await write(page, 'Posición Y (%)', '-30');
  await expect
    .poll(async () => {
      const box = await brightBox(page);
      return [box.left - centered.left, box.top - centered.top].map((shift) =>
        Math.round(shift * 50),
      );
    })
    .toEqual([10, -15]);
  // Fuera de su tramo ya no está.
  await goTo(page, '6:00');
  await expect.poll(async () => (await brightBox(page)).right).toBe(0);
});

test('los ajustes de color y los keyframes de opacidad se ven', async ({ page }) => {
  await withClips(page, 'naranja.png');
  await expectPixel(page, ORANGE);
  await inspect(page, 'naranja.png');
  await write(page, 'Saturación', '-100');
  // Sin saturación queda la luminancia: 0,2126 de rojo y 0,7152 de verde.
  await expectPixel(page, [172, 172, 172]);
  await write(page, 'Saturación', '0');
  await expectPixel(page, ORANGE);

  await page.getByRole('button', { name: 'Añadir keyframe de Opacidad' }).click();
  await write(page, 'Opacidad (%)', '0');
  await expectPixel(page, [0, 0, 0]);
  await goTo(page, '2:00');
  await openInspector(page);
  await write(page, 'Opacidad (%)', '100');
  await expectPixel(page, ORANGE);
  await goTo(page, '1:00');
  await expectPixel(page, [128, 83, 0]);
  await goTo(page, '0:12');
  await expectPixel(page, [61, 40, 0]);
});

test('transición entre dos clips', async ({ page }) => {
  await withClips(page, 'rgb.mp4', 'naranja.png');
  await addTransition(page, 'Cortinilla a la izquierda');
  await goTo(page, '3:00');
  // A mitad, el azul del vídeo, congelado en su último fotograma, comparte imagen con el naranja.
  await expectPixel(page, [0, 0, 254], [0.4, 0.5]);
  await expectPixel(page, ORANGE, [0.6, 0.5]);
  await goTo(page, '2:10');
  await expectPixel(page, [0, 0, 254], [0.6, 0.5]);
  await goTo(page, '3:13');
  await expectPixel(page, ORANGE, [0.4, 0.5]);
});

test('transición en la división de un mismo vídeo, parada y en marcha', async ({ page }) => {
  await withClips(page, 'rgb.mp4');
  await seek(page, '1:00');
  await page.getByRole('button', { name: 'Dividir en el cabezal' }).click();
  // Se quita del segundo tramo lo verde: al otro lado del corte empieza el azul.
  await page.keyboard.press('Escape');
  await seek(page, '2:00');
  await page.getByRole('button', { name: 'Dividir en el cabezal' }).click();
  // Con el teclado: en un teléfono, un clip tan corto casi no asoma tras el botón del corte.
  await page.locator('[data-clip-id]').nth(1).getByRole('button').first().press('Enter');
  await page.keyboard.press('Shift+Delete');
  await expect(page.locator('[data-clip-id]')).toHaveCount(2);
  await addTransition(page, 'Fundido encadenado');

  // Dos lecturas del mismo archivo en tiempos distintos. Va del 0:13 al 1:13.
  await goTo(page, '0:23');
  // 0:23 del original es rojo; al otro lado, 1:23 es verde. La mezcla va por 10/25.
  await expectPixel(page, mix(RED, GREEN, 10 / 25));
  await goTo(page, '1:05');
  // 1:05 es verde y 2:05 azul: 17/25.
  await expectPixel(page, mix(GREEN, [0, 0, 254], 17 / 25));

  // En marcha se ve lo mismo: nunca aparece un color que no sea mezcla de esos dos.
  await goTo(page, '0');
  await control(page, 'Reproducir').click();
  const seen = new Set<string>();
  while (await control(page, 'Pausar').isVisible()) {
    const [r, g, b] = await pixel(page);
    if (r > 40 && g > 40 && b < 40) seen.add('rojo y verde');
    if (g > 40 && b > 40 && r < 40) seen.add('verde y azul');
    expect(r + g + b, `Imagen vacía o fuera de sitio: ${r},${g},${b}`).toBeGreaterThan(180);
  }
  expect([...seen].sort()).toEqual(['rojo y verde', 'verde y azul']);
});

const mix = (from: Rgb, to: Rgb, part: number) =>
  from.map((value, i) => value + ((to[i] ?? 0) - value) * part) as Rgb;

test('los fundidos de audio suenan con su forma', async ({ page }) => {
  await listen(page);
  await withClips(page, 'h264-aac.mp4');
  await inspect(page, 'h264-aac.mp4');
  await write(page, 'Fundido de entrada (s)', '1');
  await write(page, 'Fundido de salida (s)', '0.5');
  await openTab(page, 'Timeline');
  await control(page, 'Reproducir').click();
  const heard = await envelope(page, 3.6);
  // El valor central y no el pico: el tono del archivo, comprimido, ya varía un 8 %.
  const loud = heard.map(({ volume }) => volume).sort((a, b) => a - b);
  const full = loud.filter((volume) => volume > (loud.at(-1) ?? 0) / 2);
  const middle = full[Math.floor(full.length / 2)] ?? NaN;
  /** Instante en que se cruza ese nivel, entre las dos medidas que lo rodean. */
  const crossing = (level: number, list: typeof heard) => {
    const index = list.findIndex(({ volume }) => volume >= level * middle);
    const [before, after] = [list[index - 1], list[index]];
    if (!before || !after) return NaN;
    const part = (level * middle - before.volume) / (after.volume - before.volume);
    return before.time + (after.time - before.time) * part;
  };
  const backwards = heard.toReversed();
  const entry = crossing(0.8, heard) - crossing(0.2, heard);
  const exit = crossing(0.2, backwards) - crossing(0.8, backwards);
  console.log(`Del 20 al 80 %: entrada ${entry.toFixed(3)} s, salida ${exit.toFixed(3)} s`);
  expect(entry).toBeCloseTo(0.6, 1);
  expect(exit).toBeCloseTo(0.3, 1);
});

test('una transición en una división no altera el volumen', async ({ page }) => {
  await listen(page);
  await withClips(page, 'h264-aac.mp4');
  await seek(page, '1:12');
  await page.getByRole('button', { name: 'Dividir en el cabezal' }).click();
  await addTransition(page, 'Fundido encadenado');
  await goTo(page, '0');
  await control(page, 'Reproducir').click();
  const heard = await envelope(page, 2.6);
  const start = heard.find(({ volume }) => volume > 0.02)?.time ?? NaN;
  const body = heard.filter(({ time }) => time > start + 0.2 && time < start + 2.3);
  const volumes = body.map(({ volume }) => volume);
  console.log(`Volumen entre ${Math.min(...volumes)} y ${Math.max(...volumes)}`);
  // El propio archivo, comprimido, ya varía un 8 %. Con la curva equivocada subiría un 41 %.
  expect(Math.max(...volumes) / Math.min(...volumes)).toBeLessThan(1.12);
});
