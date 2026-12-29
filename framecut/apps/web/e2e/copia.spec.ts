import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createProject, expectAccessible, fixture, importFiles, openTab, saved } from './helpers';

const FILE = 'h264-aac.mp4';
const openInput = (page: Page) => page.locator('input[type="file"]');

async function saveBackup(page: Page, name: string) {
  await page.goto('/');
  await page.getByRole('button', { name: `Opciones de ${name}` }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'Guardar copia' }).click();
  const file = await download;
  return { path: await file.path(), fileName: file.suggestedFilename() };
}

test('una copia lleva el proyecto con sus vídeos a otro dispositivo', async ({ page, browser }) => {
  await createProject(page, 'Viaje: Roma 1');
  await importFiles(page, FILE);
  await page.getByRole('button', { name: `Añadir ${FILE}` }).click();
  await saved(page);
  const { path, fileName } = await saveBackup(page, 'Viaje: Roma 1');
  // Sin acentos: con ellos, este Chromium de pruebas (sin idioma en el sistema) no informa del nombre.
  expect(fileName).toBe('Viaje Roma 1.framecut');
  await expect(page.getByRole('status')).toContainText('Copia guardada');
  // El vídeo original va dentro, sin tocar.
  expect((await readFile(path)).includes(await readFile(fixture(FILE)))).toBe(true);

  // Otro navegador, con el almacén vacío.
  const context = await browser.newContext({ locale: 'es-ES' });
  const other = await context.newPage();
  await other.goto(new URL('/', page.url()).href);
  await expect(other.getByRole('button', { name: 'Abrir copia' })).toBeVisible();
  await openInput(other).setInputFiles(path);
  await expect(other.getByRole('status')).toContainText('ya está entre tus proyectos');
  await expectAccessible(other);
  await other.getByRole('link', { name: 'Viaje: Roma 1' }).click();
  await openTab(other, 'Medios');
  await expect(other.getByRole('button', { name: `Añadir ${FILE}` })).toBeVisible();
  // El clip se decodifica desde la copia: el monitor muestra imagen, no un aviso.
  await expect(other.getByRole('main').getByRole('alert')).toHaveCount(0);
  await context.close();
});

test('abrir una copia nunca sustituye al proyecto que ya estaba', async ({ page }) => {
  await createProject(page, 'Doble');
  const { path } = await saveBackup(page, 'Doble');
  await openInput(page).setInputFiles(path);
  await expect(page.getByRole('link', { name: 'Doble' })).toHaveCount(2);
});

test('explica por qué no puede abrir un archivo', async ({ page }) => {
  await createProject(page, 'Cortado');
  const { path } = await saveBackup(page, 'Cortado');
  await openInput(page).setInputFiles(fixture('foto.jpg'));
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'Ese archivo no es una copia de FRAMECUT.',
  );
  const whole = await readFile(path);
  await openInput(page).setInputFiles({
    name: 'x.framecut',
    mimeType: '',
    buffer: whole.subarray(0, -5),
  });
  await expect(page.getByRole('main').getByRole('alert')).toContainText('incompleta');
  await expect(page.getByRole('list', { name: 'Tus proyectos' }).getByRole('listitem')).toHaveCount(
    1,
  );
});
