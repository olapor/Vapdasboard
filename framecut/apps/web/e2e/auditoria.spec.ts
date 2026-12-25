import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createMediaClip, FLICKS_PER_SECOND as S } from '@framecut/core';
import type { Asset, ProjectDocument, Track } from '@framecut/core';
import { dialog, startExport, withoutPicker } from './export-helpers';
import { createProject, fixture } from './helpers';
import { control, pixel, withClips } from './monitor-helpers';

/**
 * Fallos confirmados en docs/auditoria-fases-1-5.md. Con `test.fail` la suite sigue en verde; al
 * corregir uno, la prueba avisa y solo hay que quitarle la marca.
 */
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'escritorio', 'No dependen del tamaño');
});

const track = (name: string, clips: Track['clips']): Track => ({
  id: name,
  kind: 'video',
  name,
  muted: false,
  hidden: false,
  locked: false,
  clips,
  transitions: [],
});

const clip = (id: string, assetId: string, start: number, duration: number) =>
  createMediaClip({
    id,
    assetId,
    start: Math.round(start * S),
    duration: Math.round(duration * S),
    sourceIn: 0,
    sourceOut: Math.round(duration * S),
    speed: 1,
  });

/** Abre un proyecto ya montado. Todos sus recursos comparten el mismo archivo. */
async function openProject(page: Page, assets: Asset[], tracks: Track[], base64: string | null) {
  const document: ProjectDocument = {
    schemaVersion: 2,
    id: 'auditoria',
    name: 'Auditoría',
    createdAt: new Date(0).toISOString(),
    settings: {
      width: 320,
      height: 180,
      frameRate: { num: 25, den: 1 },
      sampleRate: 48000,
      background: '#000000',
    },
    assets: Object.fromEntries(assets.map((asset) => [asset.id, asset])),
    tracks,
  };
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Crea tu primer proyecto' })).toBeVisible();
  await page.evaluate(
    async ({ project, data }) => {
      let file: Blob;
      if (data === null) {
        // Una foto de teléfono: 12 megapíxeles.
        const canvas = new OffscreenCanvas(4032, 3024);
        const context = canvas.getContext('2d')!;
        context.fillStyle = 'orange';
        context.fillRect(0, 0, 4032, 3024);
        file = await canvas.convertToBlob({ type: 'image/jpeg' });
      } else {
        file = await (await fetch(`data:application/octet-stream;base64,${data}`)).blob();
      }
      const db = await new Promise<IDBDatabase>((resolve) => {
        const request = indexedDB.open('framecut');
        request.onsuccess = () => resolve(request.result);
      });
      const tx = db.transaction(['documents', 'projects', 'media'], 'readwrite');
      tx.objectStore('documents').put({ id: project.id, revision: 1, document: project });
      for (const id of Object.keys(project.assets)) {
        tx.objectStore('media').put({ id, file, thumbnail: null, peaks: null });
      }
      await new Promise((resolve) => (tx.oncomplete = resolve));
      db.close();
    },
    { project: document, data: base64 },
  );
  await page.goto('/editor/auditoria');
  await expect(page.locator('[data-clip-id]')).toHaveCount(tracks.flatMap((t) => t.clips).length);
}

test('exporta un montaje de más de 24 archivos con un clip largo debajo', async ({ page }) => {
  test.fail();
  await withoutPicker(page);
  const video = (id: string): Asset => ({
    kind: 'video',
    id,
    name: `${id}.mp4`,
    bytes: 1,
    duration: 3 * S,
    width: 320,
    height: 180,
    averageFrameRate: 25,
    videoCodec: 'H.264',
    audio: null,
  });
  const ids = Array.from({ length: 26 }, (_, index) => `corto${index}`);
  await openProject(
    page,
    ['fondo', ...ids].map(video),
    [
      track('V1', [clip('largo', 'fondo', 0, 3)]),
      track(
        'V2',
        ids.map((id, index) => clip(`clip-${id}`, id, index * 0.08, 0.08)),
      ),
    ],
    readFileSync(fixture('h264-aac.mp4')).toString('base64'),
  );
  await startExport(page);
  await expect(dialog(page).getByRole('button', { name: /Guardar vídeo|Volver/ })).toBeVisible({
    timeout: 10_000,
  });
  await expect(dialog(page).getByRole('button', { name: 'Guardar vídeo' })).toBeVisible({
    timeout: 500,
  });
});

test('cuatro fotos de teléfono a la vez se ven todas', async ({ page }) => {
  test.fail();
  const spots = [-0.25, 0.25].flatMap((y) => [-0.25, 0.25].map((x) => ({ x, y })));
  await openProject(
    page,
    spots.map((_, index) => ({
      kind: 'image',
      id: `foto${index}`,
      name: `foto${index}.jpg`,
      bytes: 1,
      width: 4032,
      height: 3024,
    })),
    spots.map(({ x, y }, index) =>
      track(`V${index + 1}`, [
        {
          ...clip(`clip${index}`, `foto${index}`, 0, 5),
          transform: { x, y, scale: 0.5, rotation: 0, opacity: 1 },
        },
      ]),
    ),
    null,
  );
  await expect
    .poll(
      async () =>
        (await Promise.all(spots.map(({ x, y }) => pixel(page, 0.5 + x, 0.5 + y)))).filter(
          ([red]) => red > 200,
        ).length,
      { timeout: 5000 },
    )
    .toBe(4);
});

test('recargar justo después de editar no pierde el cambio', async ({ page }) => {
  test.fail();
  await createProject(page, 'Antes');
  await page.getByLabel('Nombre del proyecto').fill('Después');
  await page.getByLabel('Nombre del proyecto').press('Enter');
  await page.reload();
  await expect(page.getByLabel('Nombre del proyecto')).toHaveValue('Después', { timeout: 3000 });
});

test('volver a Proyectos con cambios que no se han podido guardar avisa antes', async ({
  page,
}) => {
  test.fail();
  await createProject(page, 'Antes');
  await page.evaluate(() => {
    const put = Reflect.get(IDBObjectStore.prototype, 'put');
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'documents') throw new DOMException('', 'QuotaExceededError');
      return put.apply(this, args);
    };
  });
  await page.getByLabel('Nombre del proyecto').fill('Después');
  await page.getByLabel('Nombre del proyecto').press('Enter');
  await expect(page.getByText('Tus últimos cambios no se han podido guardar')).toBeVisible();
  await page.getByRole('link', { name: 'Volver a Proyectos' }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible({ timeout: 2000 });
});

test('el espacio reproduce también tras mover un deslizador', async ({ page }) => {
  test.fail();
  await withClips(page, 'rgb.mp4');
  await page.locator('[data-clip-id] button').first().click();
  await page.getByRole('slider', { name: /Escala/ }).click();
  await page.keyboard.press('Space');
  await expect(control(page, 'Pausar')).toBeVisible({ timeout: 2000 });
});
