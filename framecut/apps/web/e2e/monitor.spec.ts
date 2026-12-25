import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createProject, expectAccessible, importFiles, openTab, saved } from './helpers';
import { control, monitor, pixel, position, seek, timecode, withClips } from './monitor-helpers';
import type { Rgb } from './monitor-helpers';

function colorName([r, g, b]: Rgb): string {
  const high = [r, g, b].map((value) => value > 140);
  const low = [r, g, b].map((value) => value < 100);
  if (high.every(Boolean)) return 'blanco';
  if (r > 200 && g > 120 && g < 200 && b < 60) return 'naranja';
  if (high[0] && low[1] && low[2]) return 'rojo';
  if (low[0] && high[1] && low[2]) return 'verde';
  if (low[0] && low[1] && high[2]) return 'azul';
  if (low[0] && high[1] && high[2]) return 'cian';
  if (Math.max(r, g, b) < 40) return 'negro';
  return `${r},${g},${b}`;
}

const expectColor = (page: Page, color: string, x?: number, y?: number) =>
  expect.poll(async () => colorName(await pixel(page, x, y)), { timeout: 5000 }).toBe(color);

const seconds = async (page: Page) => {
  const [h = 0, m = 0, s = 0, f = 0] = ((await timecode(page).textContent()) ?? '')
    .split(':')
    .map(Number);
  return h * 3600 + m * 60 + s + f / 25;
};

test('muestra el fotograma exacto de cada instante', async ({ page }) => {
  await createProject(page, 'Vacío');
  await expect(page.getByRole('img', { name: /Fotograma vacío de 1920 por 1080/ })).toBeVisible();
  await expect(control(page, 'Reproducir')).toHaveAttribute('aria-disabled', 'true');
  await expectColor(page, 'negro');

  await withClips(page, 'rgb.mp4', 'naranja.png');
  for (const [time, color] of [
    ['0:24', 'rojo'],
    ['1:00', 'verde'],
    ['2:24', 'azul'],
    ['3:00', 'naranja'],
    ['0:00', 'rojo'],
    ['8:00', 'naranja'], // El final exacto conserva el último fotograma.
    ['9:00', 'negro'],
  ] as const) {
    await seek(page, time);
    await expectColor(page, color);
  }
  // Los controles van de fotograma en fotograma.
  await seek(page, '1:00');
  await control(page, 'Fotograma anterior').click();
  await expect(timecode(page)).toHaveText('00:00:00:24');
  await expectColor(page, 'rojo');
  await control(page, 'Fotograma siguiente').click();
  await expectColor(page, 'verde');
  await control(page, 'Ir al final').click();
  await expect(timecode(page)).toHaveText('00:00:08:00');
  await control(page, 'Ir al principio').click();
  await expectColor(page, 'rojo');
  await expect(page.getByRole('img', { name: 'Imagen del proyecto en 00:00:00:00' })).toBeVisible();
  await expectAccessible(page);
});

test('al buscar deprisa se queda con la última petición', async ({ page }) => {
  await withClips(page, 'rgb.mp4');
  for (let round = 0; round < 3; round++) {
    for (const time of ['2:10', '0:10', '1:20', '2:20', '1:10']) await seek(page, time);
    await expectColor(page, 'verde');
    await page.waitForTimeout(200);
    expect(colorName(await pixel(page))).toBe('verde');
  }
});

test('un vídeo de móvil girado se ve derecho y con su proporción', async ({ page }) => {
  await withClips(page, 'girado.mov');
  // Colores que FFmpeg da para ese mismo fotograma ya girado, de arriba abajo.
  await expectColor(page, 'cian', 0.62, 0.05);
  await expectColor(page, 'azul', 0.62, 0.35);
  await expectColor(page, 'verde', 0.62, 0.7);
  await expectColor(page, 'rojo', 0.62, 0.95);
  await expectColor(page, 'negro', 0.3, 0.5);
  await expectColor(page, 'negro', 0.7, 0.5);
});

test('las pistas se superponen en orden, y ocultarlas tiene efecto', async ({ page }) => {
  await createProject(page, 'Capas');
  await importFiles(page, 'naranja.png', 'rgb.mp4');
  await page.getByRole('button', { name: 'Añadir naranja.png a la timeline' }).click();
  await openTab(page, 'Timeline');
  await page.getByRole('button', { name: 'Opciones de la pista V1' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Bloquear' }).click();
  await page.getByRole('button', { name: 'Añadir pista' }).click();
  await page.getByRole('menuitem', { name: 'Pista de vídeo' }).click();
  await openTab(page, 'Medios');
  await page.getByRole('button', { name: 'Añadir rgb.mp4 a la timeline' }).click();
  await openTab(page, 'Timeline');
  await seek(page, '1:10');
  await expectColor(page, 'verde');

  const hide = async (track: string) => {
    await page.getByRole('button', { name: `Opciones de la pista ${track}` }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Ocultar' }).click();
  };
  await hide('V2');
  await expectColor(page, 'naranja');
  await hide('V1');
  await expectColor(page, 'negro');
  await expect(page.getByRole('img', { name: /Fotograma vacío/ })).toBeVisible();
  await page.getByRole('button', { name: /^Deshacer/ }).click();
  await page.getByRole('button', { name: /^Deshacer/ }).click();
  await expectColor(page, 'verde');
});

test('reproduce a velocidad real, se para al final y vuelve a empezar', async ({ page }) => {
  await withClips(page, 'rgb.mp4');
  await control(page, 'Reproducir').click();
  await expect(control(page, 'Pausar')).toBeVisible();
  await expect.poll(() => seconds(page), { timeout: 5000 }).toBeGreaterThan(0.2);
  // El reloj de la página y el del cabezal deben avanzar lo mismo.
  const [wall, played] = await page.evaluate(async () => {
    const read = () => {
      const [, , s = 0, f = 0] = (document.querySelector('[data-timecode]')?.textContent ?? '')
        .split(':')
        .map(Number);
      return s + f / 25;
    };
    const [from, start] = [read(), performance.now()];
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return [(performance.now() - start) / 1000, read() - from];
  });
  expect(Math.abs(wall - played)).toBeLessThan(0.12);
  await expect(control(page, 'Reproducir')).toBeVisible({ timeout: 5000 });
  await expect(timecode(page)).toHaveText('00:00:03:00');
  await expect(position(page)).toHaveValue('00:00:03:00');
  await expectColor(page, 'azul');

  // Desde el final, empieza otra vez. Al pausar, el fotograma es el del cabezal.
  await control(page, 'Reproducir').click();
  await expect.poll(() => seconds(page)).toBeGreaterThan(1.2);
  await expect.poll(() => seconds(page)).toBeLessThan(2.9);
  await control(page, 'Pausar').click();
  const stopped = await seconds(page);
  await expectColor(page, stopped < 1 ? 'rojo' : stopped < 2 ? 'verde' : 'azul');
  await page.waitForTimeout(300);
  expect(await seconds(page)).toBe(stopped);
});

test('editar y saltar mientras se reproduce se refleja sin parar', async ({ page }) => {
  await withClips(page, 'rgb.mp4', 'naranja.png');
  await seek(page, '3:00');
  await control(page, 'Reproducir').click();
  await expect.poll(() => seconds(page)).toBeGreaterThan(3.2);
  await expectColor(page, 'naranja');
  await page.getByRole('button', { name: 'Opciones de la pista V1' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Ocultar' }).click();
  await expectColor(page, 'negro');
  await expect(control(page, 'Pausar')).toBeVisible();
  await page.getByRole('button', { name: /^Deshacer/ }).click();
  await expectColor(page, 'naranja');
  // Saltar no detiene la reproducción.
  await control(page, 'Ir al principio').click();
  await expectColor(page, 'rojo');
  await expect(control(page, 'Pausar')).toBeVisible();
  await expect.poll(() => seconds(page), { timeout: 5000 }).toBeGreaterThan(1.1);
  await expectColor(page, 'verde');
});

test('espacio: reproduce tras un clic de ratón, pulsa el botón si se llegó con teclado', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'Interacción de escritorio');
  await withClips(page, 'rgb.mp4');
  await page.locator('[data-clip-id]').getByRole('button').click();
  await page.keyboard.press('Space');
  await expect(control(page, 'Pausar')).toBeVisible();
  // El clip sigue seleccionado: el espacio no lo ha vuelto a pulsar.
  await expect(page.locator('[data-clip-id]').getByRole('button')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.press('Space');
  await expect(control(page, 'Reproducir')).toBeVisible();

  await page.keyboard.press('Home');
  const snapping = page.getByRole('button', { name: 'Imán' });
  await expect(snapping).toHaveAttribute('aria-pressed', 'true');
  while (!(await snapping.evaluate((button) => button === document.activeElement))) {
    await page.keyboard.press('Shift+Tab');
  }
  await page.keyboard.press('Space');
  await expect(snapping).toHaveAttribute('aria-pressed', 'false');
  await expect(control(page, 'Reproducir')).toBeVisible();
  // Escribir un espacio en un campo es escribir.
  await page.getByLabel('Nombre del proyecto').fill('dos');
  await page.getByLabel('Nombre del proyecto').press('Space');
  await expect(page.getByLabel('Nombre del proyecto')).toHaveValue('dos ');
  await expect(control(page, 'Reproducir')).toBeVisible();
  // K sirve desde cualquier botón.
  await snapping.focus();
  await page.keyboard.press('k');
  await expect(control(page, 'Pausar')).toBeVisible();
});

test('el arrastre en curso se ve antes de soltar', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Interacción de escritorio');
  await withClips(page, 'rgb.mp4');
  await seek(page, '0:10');
  await expectColor(page, 'rojo');
  const box = await page.locator('[data-clip-id]').boundingBox();
  if (!box) throw new Error('Sin clip');
  await page.mouse.move(box.x + 100, box.y + 30);
  await page.mouse.down();
  await page.mouse.move(box.x + 300, box.y + 30, { steps: 5 });
  await expectColor(page, 'negro');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expectColor(page, 'rojo');
});

test('cambiar de distribución conserva la imagen', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await withClips(page, 'rgb.mp4');
  await seek(page, '1:10');
  await expectColor(page, 'verde');
  await page.setViewportSize({ width: 834, height: 1112 });
  await expect(page.getByRole('tab', { name: 'Medios' })).toBeVisible();
  await expectColor(page, 'verde');
  await page.setViewportSize({ width: 1440, height: 900 });
  // La distribución nueva vuelve a crear los campos: escribir antes sería hacerlo en el que se va.
  await expect(page.getByRole('tab', { name: 'Medios' })).toBeHidden();
  await seek(page, '2:10');
  await expect(timecode(page)).toHaveText('00:00:02:10');
  await expectColor(page, 'azul');
  // El lienzo tiene los píxeles que se ven, con la proporción del proyecto.
  const [width, height, shown] = await monitor(page)
    .locator('canvas')
    .evaluate((c: HTMLCanvasElement) => [c.width, c.height, c.getBoundingClientRect().width]);
  expect(Math.abs((width ?? 0) - (shown ?? 0))).toBeLessThan(2);
  expect((width ?? 0) / (height ?? 1)).toBeCloseTo(16 / 9, 1);
});

test('salir del editor lo detiene todo', async ({ page }) => {
  await page.addInitScript(() => {
    const contexts: AudioContext[] = [];
    Object.assign(window, { contexts });
    window.AudioContext = class extends AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options);
        contexts.push(this);
      }
    };
  });
  await withClips(page, 'rgb.mp4');
  await control(page, 'Reproducir').click();
  await expect.poll(() => seconds(page)).toBeGreaterThan(0.2);
  expect(page.workers().length).toBeGreaterThanOrEqual(2);
  await page.getByRole('link', { name: 'Volver a Proyectos' }).click();
  await expect(page.getByRole('heading', { name: 'Proyectos' })).toBeVisible();
  await expect.poll(() => page.workers().length).toBe(0);
  const states = await page.evaluate(() =>
    (window as unknown as { contexts: AudioContext[] }).contexts.map((context) => context.state),
  );
  expect(states).toEqual(['closed']);
});

test.describe('cuando algo falla', () => {
  test('un archivo que ya no está se nombra, y lo demás se ve', async ({ page }) => {
    await withClips(page, 'rgb.mp4', 'naranja.png');
    await saved(page);
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('framecut');
          open.onerror = () => reject(open.error ?? new Error());
          open.onsuccess = () => {
            const tx = open.result.transaction(['media', 'documents'], 'readwrite');
            const documents = tx.objectStore('documents').getAll();
            documents.onsuccess = () => {
              const [record] = documents.result as [
                { document: { assets: Record<string, { name: string }> } },
              ];
              for (const [id, asset] of Object.entries(record.document.assets)) {
                if (asset.name === 'rgb.mp4') tx.objectStore('media').delete(id);
              }
            };
            tx.oncomplete = () => {
              open.result.close();
              resolve();
            };
          };
        }),
    );
    await page.reload();
    await expect(page.getByText('Falta el archivo «rgb.mp4» en este navegador.')).toBeVisible();
    await expectAccessible(page);
    await openTab(page, 'Timeline');
    // Se puede reproducir igualmente; el aviso desaparece cuando el archivo ya no hace falta.
    await seek(page, '2:15');
    await control(page, 'Reproducir').click();
    await expectColor(page, 'naranja');
    await control(page, 'Pausar').click();
    await expect(page.getByText('Falta el archivo')).toBeHidden();
  });

  test('avisa de que está cargando y, si el proceso cae, ofrece recargar', async ({ page }) => {
    await page.addInitScript(() => {
      const post = Worker.prototype.postMessage;
      const later = (worker: Worker, args: unknown[]) =>
        setTimeout(() => Reflect.apply(post, worker, args), 1500);
      Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
        const [message] = args as [{ type?: string }];
        if (message.type === 'render' && 'lento' in window) later(this, args);
        else Reflect.apply(post, this, args);
      } as typeof post;
    });
    await withClips(page, 'rgb.mp4');
    await page.evaluate(() => Object.assign(window, { lento: true }));
    await seek(page, '1:10');
    await expect(monitor(page).getByText('Cargando…')).toBeVisible();
    await expectColor(page, 'verde');
    await expect(monitor(page).getByText('Cargando…')).toBeHidden();

    await page.route(/worker/, (route) => route.abort());
    await page.reload();
    await expect(page.getByText('La vista previa ha dejado de funcionar.')).toBeVisible();
    await expect(monitor(page).getByRole('button', { name: 'Recargar' })).toBeVisible();
    await expectAccessible(page);
  });
});
