import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import {
  createProject,
  expectAccessible,
  importFiles,
  openInspector,
  openTab,
  saved,
} from './helpers';

const clips = (page: Page) => page.locator('[data-clip-id]');
const clip = (page: Page, name: string | RegExp) => clips(page).getByRole('button', { name });
const undo = (page: Page) => page.getByRole('button', { name: /^Deshacer/ });

async function seek(page: Page, timecode: string) {
  await openTab(page, 'Timeline');
  const position = page.getByLabel('Posición del cabezal');
  await position.fill(timecode);
  await position.press('Enter');
}

async function withClips(page: Page, ...files: string[]) {
  await createProject(page, 'Efectos');
  await importFiles(page, ...new Set(files));
  for (const name of files) {
    await page.getByRole('button', { name: `Añadir ${name} a la timeline` }).click();
  }
  await seek(page, '0');
  await expect(clips(page)).toHaveCount(files.length);
}

/** Selecciona un clip por su esquina, lejos del botón del corte, y abre el inspector. */
async function inspect(page: Page, name: string) {
  await openTab(page, 'Timeline');
  await clip(page, name)
    .first()
    .click({ position: { x: 30, y: 8 } });
  await openInspector(page);
}

async function write(field: Locator, value: string) {
  await field.fill(value);
  await field.press('Enter');
}

const value = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true });

/** Arrastra el tirador pasando por varios puntos. */
async function slide(page: Page, name: string, to: number) {
  await slider(page, name).evaluate((element, target) => {
    const input = element as HTMLInputElement;
    const from = input.valueAsNumber;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    for (let step = 1; step <= 5; step++) {
      set?.call(input, String(from + ((target - from) * step) / 5));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, to);
}

test('textos: añadir, escribir, dar estilo, alargar, dividir y conservar', async ({ page }) => {
  await createProject(page, 'Textos');
  await openTab(page, 'Medios');
  await page.getByRole('button', { name: 'Texto', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Título', exact: true }).click();
  // Pista y clip se crean, y se deshacen, a la vez.
  await undo(page).click();
  await expect(undo(page)).toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('button', { name: /^Rehacer/ }).click();

  await openTab(page, 'Timeline');
  await expect(clip(page, 'Título, pista T1, de 00:00:00:00 a 00:00:05:00')).toBeVisible();
  // En el mismo instante no cabe otro: va a una pista nueva en vez de sustituirlo.
  await page.getByRole('button', { name: 'Añadir pista o texto' }).click();
  await page.getByRole('menuitem', { name: 'Subtítulo' }).click();
  await expect(clip(page, 'Subtítulo, pista T2')).toHaveAttribute('aria-pressed', 'true');
  await expectAccessible(page);

  await openInspector(page);
  await page.getByLabel('Contenido').fill('Hola\nmundo');
  await page.getByLabel('Tipo de letra').selectOption({ label: 'Con remates' });
  await page.getByRole('checkbox', { name: 'Negrita' }).check();
  await page.getByRole('button', { name: 'A la derecha' }).click();
  await write(value(page, 'Tamaño (%)'), '8,5');
  await expect(value(page, 'Tamaño (%)')).toHaveValue('8.5');
  await page.getByRole('checkbox', { name: 'Caja de fondo' }).uncheck();
  await expect(page.getByLabel('Color de la caja')).toBeHidden();
  // Un texto no tiene velocidad, color de imagen ni sonido.
  for (const name of ['Color', 'Audio']) {
    await expect(page.getByRole('region', { name, exact: true })).toHaveCount(0);
  }
  await expect(page.getByLabel('Velocidad (%)')).toHaveCount(0);
  await write(page.getByLabel('Duración'), '1:00:00');
  await expect(page.getByLabel('Duración')).toHaveValue('00:01:00:00');
  await expectAccessible(page);

  await seek(page, '2:00');
  await page.getByRole('button', { name: 'Dividir en el cabezal' }).click();
  await expect(clip(page, 'Hola')).toHaveCount(2);

  await saved(page);
  await page.reload();
  await inspect(page, 'Hola');
  await expect(page.getByLabel('Contenido')).toHaveValue('Hola\nmundo');
  await expect(page.getByLabel('Tipo de letra')).toHaveValue('serif');
  await expect(page.getByRole('button', { name: 'A la derecha' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Restablecer estilo del texto' }).click();
  await expect(page.getByLabel('Contenido')).toHaveValue('Hola\nmundo');
  await expect(page.getByLabel('Tipo de letra')).toHaveValue('archivo');
});

test('transformar y animar con keyframes', async ({ page }) => {
  await withClips(page, 'naranja.png');
  await inspect(page, 'naranja.png');

  // Un arrastre entero se deshace de una vez.
  await slider(page, 'Escala (%)').scrollIntoViewIfNeeded();
  const box = await slider(page, 'Escala (%)').boundingBox();
  if (!box) throw new Error('Deslizador sin tamaño');
  await page.mouse.move(box.x + box.width / 3, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(value(page, 'Escala (%)')).toHaveValue('300');
  await undo(page).click();
  await expect(value(page, 'Escala (%)')).toHaveValue('100');
  await write(value(page, 'Escala (%)'), '5000');
  await expect(page.getByText('Usa un número entre 1 y 1000.')).toBeVisible();
  await value(page, 'Escala (%)').press('Escape');

  await page.getByRole('button', { name: 'Añadir keyframe de Opacidad' }).click();
  await write(value(page, 'Opacidad (%)'), '0');
  await seek(page, '2:00');
  await openInspector(page);
  await slide(page, 'Opacidad (%)', 100);
  const remove = page.getByRole('button', { name: 'Quitar keyframe de Opacidad' });
  await expect(remove).toHaveAttribute('aria-pressed', 'true');
  await expectAccessible(page);

  await seek(page, '1:00');
  await expect(page.locator('[data-keyframe]')).toHaveCount(2);
  await openInspector(page);
  await expect(value(page, 'Opacidad (%)')).toHaveValue('50');
  await expect(remove).toHaveCount(0);

  const previous = page.getByRole('button', { name: 'Keyframe anterior de Opacidad' });
  await previous.click();
  await expect(value(page, 'Opacidad (%)')).toHaveValue('0');
  await expect(previous).toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('button', { name: 'Curva suave' }).click();
  await seek(page, '0:12');
  await openInspector(page);
  await expect(value(page, 'Opacidad (%)')).toHaveValue('14.52');

  // Fuera del clip no hay ningún instante suyo que cambiar.
  await seek(page, '20:00');
  await openInspector(page);
  await expect(slider(page, 'Opacidad (%)')).toBeDisabled();
  await expect(slider(page, 'Escala (%)')).toBeEnabled();
  await expect(page.getByText('Lleva el cabezal al clip')).toBeVisible();
  await page.getByRole('button', { name: 'Restablecer transformación' }).click();
  await expect(value(page, 'Opacidad (%)')).toHaveValue('100');
  await expect(slider(page, 'Opacidad (%)')).toBeEnabled();
});

test('color, efectos y audio se aplican, se ven y se guardan', async ({ page }) => {
  await withClips(page, 'h264-aac.mp4');
  await inspect(page, 'h264-aac.mp4');
  await slide(page, 'Saturación', -40);
  await page.getByRole('button', { name: 'Añadir efecto' }).click();
  await page.getByRole('menuitem', { name: 'Viñeta' }).click();
  await write(value(page, 'Viñeta'), '80');
  await page.getByRole('button', { name: 'Añadir efecto' }).click();
  await expect(page.getByRole('menuitem', { name: 'Viñeta' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Grano' }).click();
  await page.getByRole('button', { name: 'Quitar Grano' }).click();
  await expect(slider(page, 'Grano')).toHaveCount(0);

  await slide(page, 'Volumen (%)', 50);
  await write(value(page, 'Fundido de entrada (s)'), '1');
  await write(value(page, 'Fundido de salida (s)'), '2.5');
  await expect(page.getByText('Usa un número entre 0 y 2.')).toBeVisible();
  await write(value(page, 'Fundido de salida (s)'), '0.4');
  await expectAccessible(page);

  await saved(page);
  await page.reload();
  await openTab(page, 'Timeline');
  await expect(page.locator('[data-fade="in"]')).toHaveCSS('width', '60px');
  await expect(page.locator('[data-fade="out"]')).toHaveCSS('width', '24px');
  await inspect(page, 'h264-aac.mp4');
  await expect(value(page, 'Saturación')).toHaveValue('-40');
  await expect(value(page, 'Viñeta')).toHaveValue('80');
  await expect(value(page, 'Volumen (%)')).toHaveValue('50');

  // Plegar una sección se recuerda al cambiar de clip, y el resto sigue a la vista.
  await page.getByRole('button', { name: 'Color', exact: true }).click();
  await expect(slider(page, 'Saturación')).toBeHidden();
  await page.getByRole('button', { name: 'Restablecer audio' }).click();
  await expect(value(page, 'Volumen (%)')).toHaveValue('100');
  await expect(page.locator('[data-fade]')).toHaveCount(0);
});

test('transiciones: añadir desde el corte, ajustar y quitar', async ({ page }) => {
  await withClips(page, 'h264-aac.mp4', 'naranja.png');
  const add = page.getByRole('button', {
    name: 'Añadir transición entre h264-aac.mp4 y naranja.png',
  });
  // Solo con teclado.
  await add.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitem', { name: 'Fundido encadenado' }).press('Enter');
  const transition = page.getByRole('button', { name: /entre h264-aac.mp4 y naranja.png/ });
  await expect(transition).toHaveAttribute('aria-pressed', 'true');
  await expect(transition).toBeFocused();
  await expect(page.locator('[data-transition="dissolve"]')).toHaveCSS('width', '60px');
  await expectAccessible(page);

  await openInspector(page);
  await page.getByLabel('Tipo').selectOption({ label: 'Cortinilla a la izquierda' });
  await write(value(page, 'Duración (s)'), '9');
  await expect(page.getByText('Usa un número entre 0.08 y 3.')).toBeVisible();
  await slide(page, 'Duración (s)', 2);
  await expect(value(page, 'Duración (s)')).toHaveValue('2');
  await expectAccessible(page);

  // Dividir cerca del corte la acorta; separar los clips la retira, y deshacer la devuelve.
  await seek(page, '2:15');
  await page.getByRole('button', { name: 'Dividir en el cabezal' }).click();
  await expect(page.locator('[data-transition="wipe-left"]')).toHaveCSS('width', '24px');
  await undo(page).click();
  await clip(page, 'naranja.png').click({ position: { x: 100, y: 8 } });
  await page.keyboard.press('Control+ArrowRight');
  await expect(page.locator('[data-transition]')).toHaveCount(0);
  await undo(page).click();
  await expect(page.locator('[data-transition]')).toHaveCount(1);

  await saved(page);
  await page.reload();
  await openTab(page, 'Timeline');
  await page.getByRole('button', { name: /^Cortinilla a la izquierda/ }).click();
  await page.getByRole('button', { name: 'Quitar transición' }).first().click();
  await expect(page.locator('[data-transition]')).toHaveCount(0);
  await expect(add).toBeVisible();
});

test('en audio, la transición es un fundido cruzado', async ({ page }) => {
  await withClips(page, 'tono-silencio.mp3', 'tono-silencio.mp3');
  await page.getByRole('button', { name: /^Añadir transición/ }).click();
  await expect(page.getByRole('menuitem')).toHaveText(['Fundido cruzado']);
  await page.getByRole('menuitem').click();
  await openInspector(page);
  await expect(page.getByRole('heading', { name: 'Fundido cruzado' })).toBeVisible();
  await expect(page.getByLabel('Tipo')).toHaveCount(0);
});

test('una pista bloqueada se puede consultar, pero no cambiar', async ({ page }) => {
  await withClips(page, 'naranja.png');
  await page.getByRole('button', { name: 'Opciones de la pista V1' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Bloquear' }).click();
  await inspect(page, 'naranja.png');
  await expect(page.getByText('La pista está bloqueada.')).toBeVisible();
  await expect(slider(page, 'Escala (%)')).toBeDisabled();
  await expectAccessible(page);
});

test('un proyecto de la versión anterior se abre entero y se puede seguir editando', async ({
  page,
}) => {
  await withClips(page, 'h264-aac.mp4', 'naranja.png');
  await saved(page);
  // Se deja en el navegador tal como lo guardaba la fase 3.
  await page.evaluate(async () => {
    const promised = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('IndexedDB'));
      });
    interface Stored {
      document: {
        schemaVersion: number;
        tracks: { transitions?: unknown; clips: Record<string, unknown>[] }[];
      };
    }
    const db = await promised(indexedDB.open('framecut'));
    const store = db.transaction('documents', 'readwrite').objectStore('documents');
    const [record] = (await promised(store.getAll())) as Stored[];
    if (!record) throw new Error('No hay proyecto');
    record.document.schemaVersion = 1;
    const old = ['id', 'assetId', 'start', 'duration', 'sourceIn', 'sourceOut', 'speed'];
    for (const track of record.document.tracks) {
      delete track.transitions;
      track.clips = track.clips.map((item) =>
        Object.fromEntries(Object.entries(item).filter(([key]) => old.includes(key))),
      );
    }
    await promised(store.put(record));
    db.close();
  });
  await page.reload();
  await openTab(page, 'Timeline');
  await expect(clip(page, 'h264-aac.mp4')).toHaveAttribute(
    'aria-label',
    /V1, de 00:00:00:00 a 00:00:03:00/,
  );
  await expect(clip(page, 'naranja.png')).toHaveAttribute(
    'aria-label',
    /V1, de 00:00:03:00 a 00:00:08:00/,
  );
  await inspect(page, 'naranja.png');
  await write(value(page, 'Rotación (°)'), '45');
  await saved(page);
  await page.reload();
  await inspect(page, 'naranja.png');
  await expect(value(page, 'Rotación (°)')).toHaveValue('45');
});

test('con el dedo: todo mide al menos 44 px y cabe a 390 px', async ({ page, isMobile }, info) => {
  test.skip(!isMobile, 'Interacción táctil');
  if (info.project.name === 'movil') await page.setViewportSize({ width: 390, height: 844 });
  await withClips(page, 'h264-aac.mp4', 'naranja.png');
  const small = (selector: string) =>
    page.locator(selector).evaluateAll((elements) =>
      elements
        // La etiqueta de una casilla o de una pestaña forma parte de su zona activa.
        .map((element) =>
          element.matches('[type="checkbox"], [type="radio"]') ? element.closest('label') : element,
        )
        .filter((element) => element?.checkVisibility() && !element.closest('[data-clip-id]'))
        .filter((element) => Math.min(...boxOf(element)) < 44)
        .map((element) => element?.getAttribute('aria-label') ?? element?.textContent),
    );
  await page.addScriptTag({
    content: `window.boxOf = (element) => {
      const { width, height } = element.getBoundingClientRect();
      return [Math.round(width), Math.round(height)];
    };`,
  });
  const controls = 'button, input:not([type="file"]), select, textarea';
  expect(await small(`[data-editor-panel="timeline"] :is(${controls})`)).toEqual([]);

  // Con un clip seleccionado, el botón del corte no tapa su tirador de recorte, ni este su nombre.
  await clip(page, 'h264-aac.mp4').tap({ position: { x: 30, y: 8 } });
  const handle = await page.locator('[data-trim="end"]').first().boundingBox();
  const start = await page.locator('[data-trim="start"]').first().boundingBox();
  const name = await page.locator('[data-clip-id]').getByText('h264-aac.mp4').boundingBox();
  expect(name?.x ?? 0).toBeGreaterThanOrEqual((start?.x ?? NaN) + (start?.width ?? NaN));
  const cut = await page.getByRole('button', { name: /^Añadir transición/ }).boundingBox();
  expect(cut?.x ?? 0).toBeGreaterThanOrEqual((handle?.x ?? NaN) + (handle?.width ?? NaN) - 1);

  await openInspector(page);
  await page.getByRole('button', { name: 'Añadir keyframe de Escala' }).tap();
  expect(await small(`[data-editor-panel="inspector"] :is(${controls})`)).toEqual([]);
  await expectAccessible(page);

  await openTab(page, 'Timeline');
  await page.getByRole('button', { name: /^Añadir transición/ }).tap();
  await page.getByRole('menuitem', { name: 'Deslizar a la izquierda' }).tap();
  await expect(page.locator('[data-transition="slide-left"]')).toBeVisible();
});

declare const boxOf: (element: Element | null) => [number, number];
