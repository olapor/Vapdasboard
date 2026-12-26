import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  createProject,
  expectAccessible,
  fixture,
  importFiles,
  openInspector,
  saved,
} from './helpers';

// Acotado a la biblioteca: mientras se importa, el botón de cancelar también contiene el nombre.
const tile = (page: Page, name: string) =>
  page
    .getByRole('list', { name: 'Archivos del proyecto' })
    .getByRole('button', { name: new RegExp(`^(?!Añadir).*${name}`) });

/** Valor de una fila de detalles del inspector. */
const detail = (page: Page, label: string) =>
  page
    .locator('dl > div')
    .filter({ has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) })
    .locator('dd');

test('importa vídeo, audio e imagen reales, y siguen ahí al recargar', async ({ page }) => {
  await createProject(page, 'Medios');
  await importFiles(page, 'h264-aac.mp4', 'tono-silencio.mp3', 'foto.jpg', 'vp9-opus.webm');
  const list = page.getByRole('list', { name: 'Archivos del proyecto' });
  await expect(list.getByRole('listitem')).toHaveCount(4);
  await expect(list.locator('img')).toHaveCount(3); // El audio no tiene miniatura.
  await expectAccessible(page);

  await saved(page);
  await page.reload();
  await expect(list.getByRole('listitem')).toHaveCount(4);
  // La miniatura contiene imagen de verdad, no solo una etiqueta.
  await expect
    .poll(() =>
      list
        .locator('img')
        .first()
        .evaluate((i: HTMLImageElement) => i.naturalWidth),
    )
    .toBeGreaterThan(0);

  await tile(page, 'h264-aac.mp4').click();
  await openInspector(page);
  await expect(detail(page, 'Duración')).toHaveText('0:03');
  await expect(detail(page, 'Dimensiones')).toHaveText('320 × 180');
  await expect(detail(page, 'Fotogramas por segundo')).toHaveText('25 fps');
  await expect(detail(page, 'Códec de vídeo')).toHaveText('H.264');
  await expect(detail(page, 'Audio')).toHaveText('AAC, 48 kHz, mono');
  await expectAccessible(page);
});

test('un vídeo de móvil girado se describe como se ve', async ({ page }) => {
  await createProject(page, 'Girado');
  await importFiles(page, 'girado.mov');
  await tile(page, 'girado.mov').click();
  await openInspector(page);
  await expect(detail(page, 'Dimensiones')).toHaveText('180 × 320');
  await expect(detail(page, 'Audio')).toHaveText('Sin audio');
});

test('explica por qué no puede importar cada archivo', async ({ page }) => {
  await createProject(page, 'Errores');
  await importFiles(page, 'falso.mp4', 'cortado.mp4', 'hevc.mp4');
  await expect(page.getByText('No es un archivo de vídeo, audio o imagen')).toBeVisible();
  await expect(page.getByText('dañado o incompleto')).toBeVisible();
  await expect(page.getByText('no puede leer HEVC (H.265)')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Archivos del proyecto' })).toBeHidden();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Descartar el aviso de falso.mp4' }).click();
  await expect(page.getByText('falso.mp4')).toBeHidden();
});

test('quitar un medio se puede deshacer', async ({ page }) => {
  await createProject(page, 'Quitar');
  await importFiles(page, 'naranja.png');
  await tile(page, 'naranja.png').click();
  await openInspector(page);
  await page.getByRole('button', { name: 'Quitar del proyecto' }).click();
  await expect(page.getByRole('heading', { name: 'Ajustes del proyecto' })).toBeVisible();
  await page.getByRole('button', { name: 'Deshacer: quitar medio' }).click();
  const tab = page.getByRole('tab', { name: 'Medios' });
  if (await tab.isVisible()) await tab.click();
  await expect(tile(page, 'naranja.png').locator('img')).toBeVisible();
});

test('soltar archivos en cualquier parte del editor los importa', async ({ page }) => {
  await createProject(page, 'Soltar');
  const data = readFileSync(fixture('naranja.png')).toString('base64');
  const transfer = await page.evaluateHandle((base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], 'soltado.png', { type: 'image/png' }));
    return transfer;
  }, data);
  const monitor = page.locator('[data-editor-panel="monitor"]');
  await monitor.dispatchEvent('dragenter', { dataTransfer: transfer });
  await expect(page.getByText('Suelta los archivos para importarlos')).toBeVisible();
  await monitor.dispatchEvent('drop', { dataTransfer: transfer });
  await expect(tile(page, 'soltado.png')).toBeVisible();
  await expect(page.getByText('Suelta los archivos para importarlos')).toBeHidden();
});

test('el proyecto duplicado conserva sus archivos aunque se borre el original', async ({
  page,
}) => {
  await createProject(page, 'Origen');
  await importFiles(page, 'naranja.png');
  await expect(tile(page, 'naranja.png')).toBeVisible();
  await saved(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Opciones de Origen' }).click();
  await page.getByRole('menuitem', { name: 'Duplicar' }).click();
  await page.getByRole('button', { name: 'Opciones de Origen', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Eliminar' }).click();
  await page.getByRole('button', { name: 'Eliminar proyecto' }).click();
  await expect(page.getByRole('link', { name: 'Origen', exact: true })).toBeHidden();
  await page.reload(); // Ejecuta la limpieza de archivos sin usar.
  await page.getByRole('link', { name: 'Origen (copia)' }).click();
  await expect(tile(page, 'naranja.png').locator('img')).toBeVisible();
});

test('al importar, pide al navegador que no borre los proyectos', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.storage.persisted = () => Promise.resolve(false);
    navigator.storage.persist = () => {
      document.documentElement.dataset.protegido = 'si';
      return Promise.resolve(true);
    };
  });
  await createProject(page, 'Protegido');
  await importFiles(page, 'naranja.png');
  await expect(tile(page, 'naranja.png')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-protegido', 'si');
});
