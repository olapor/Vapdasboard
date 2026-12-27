import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createProject, expectAccessible, openTab, saved } from './helpers';
import { pixel, seek } from './monitor-helpers';

const text = (page: Page, number: number) =>
  page.getByRole('textbox', { name: `Texto del subtítulo ${number}`, exact: true });
const time = (page: Page, edge: 'Entrada' | 'Salida', number: number) =>
  page.getByRole('textbox', { name: `${edge} del subtítulo ${number}`, exact: true });

/** Como los que se encuentran por ahí: en Windows-1252, sin una línea en blanco y con uno al revés. */
const MESSY = Buffer.from(
  '1\r\n00:00:01,000 --> 00:00:02,000\r\n<i>¡Años!</i>\r\n2\r\n00:00:01,500 --> 00:00:04,000\r\nSegundo\r\n\r\n3\r\n00:00:06,000 --> 00:00:05,000\r\nMal\r\n',
  'latin1',
);

const addSubtitles = (page: Page, name: string, buffer: Buffer) =>
  page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name, mimeType: 'application/octet-stream', buffer });

test('importa un SRT mal formado, se edita en la lista y se exporta', async ({ page }) => {
  await createProject(page, 'Entrevista');
  // Entra por el mismo sitio que cualquier archivo.
  await addSubtitles(page, 'charla.srt', MESSY);
  await expect(page.getByText('charla.srt: 2 subtítulos en la pista T1.')).toBeVisible();
  await expect(page.getByText('Se ha descartado uno')).toBeVisible();
  await openTab(page, 'Subtítulos');
  await expect(text(page, 1)).toHaveValue('¡Años!');
  await expect(text(page, 2)).toHaveValue('Segundo');
  // El primero se corta donde empieza el segundo.
  await expect(time(page, 'Salida', 1)).toHaveValue('00:00:01:13');
  await expectAccessible(page);

  // Enfocar uno lleva la imagen a su momento, y ahí está el texto.
  await text(page, 2).focus();
  await expect(page.locator('[data-timecode]')).toHaveValue('00:00:01:13');
  await expect(page.getByRole('listitem').filter({ has: text(page, 2) })).toHaveAttribute(
    'aria-current',
    'time',
  );
  await text(page, 2).fill('Segundo, corregido');
  await time(page, 'Salida', 2).fill('3:00');
  await time(page, 'Salida', 2).press('Enter');
  await expect(time(page, 'Salida', 2)).toHaveValue('00:00:03:00');
  await time(page, 'Salida', 2).fill('1:00');
  await time(page, 'Salida', 2).press('Enter');
  await expect(page.getByText('La salida tiene que ser posterior')).toBeVisible();
  await time(page, 'Salida', 2).press('Escape');

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Más opciones de subtítulos' }).click();
  await page.getByRole('menuitem', { name: 'Exportar SRT' }).click();
  const file = await downloading;
  expect(file.suggestedFilename()).toBe('Entrevista.srt');
  expect(await readFile(await file.path(), 'utf8')).toBe(
    '\uFEFF1\n00:00:01,000 --> 00:00:01,520\n¡Años!\n\n2\n00:00:01,520 --> 00:00:03,000\nSegundo, corregido\n',
  );

  await saved(page);
  await page.reload();
  await openTab(page, 'Subtítulos');
  await expect(text(page, 2)).toHaveValue('Segundo, corregido');
});

test('importar es un solo paso de deshacer y avisa de lo que no vale', async ({ page }) => {
  await createProject(page, 'Avisos');
  await openTab(page, 'Subtítulos');
  await addSubtitles(page, 'nota.vtt', Buffer.from('WEBVTT\n\nnada'));
  await expect(page.getByText('En «nota.vtt» no hay subtítulos')).toBeVisible();
  await addSubtitles(page, 'web.vtt', Buffer.from('WEBVTT\n\n00:01.000 --> 00:02.000\nHola'));
  await expect(text(page, 1)).toHaveValue('Hola');
  await page.getByRole('button', { name: /^Deshacer/ }).click();
  await expect(page.getByText('Escucha tu vídeo y los escribe por ti')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Deshacer/ })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
});

test('se escriben desde cero y todos toman el estilo de uno', async ({ page }) => {
  await createProject(page, 'A mano');
  await openTab(page, 'Subtítulos');
  await page.getByRole('button', { name: 'Escribir uno' }).click();
  await expect(text(page, 1)).toBeFocused();
  await page.keyboard.type('Uno');
  await page.getByRole('button', { name: 'Escribir uno' }).click();
  await expect(text(page, 2)).toBeFocused();
  await page.keyboard.type('Dos');
  // El cabezal estaba dentro del primero: el segundo empieza donde acaba.
  await expect(time(page, 'Entrada', 2)).toHaveValue('00:00:02:00');

  await openTab(page, 'Editar');
  await page.getByRole('textbox', { name: 'Posición Y (%)' }).fill('-30');
  await page.getByRole('textbox', { name: 'Posición Y (%)' }).press('Enter');
  await page.getByLabel('Color de la caja').fill('#ff0000');
  await openTab(page, 'Subtítulos');
  await page.getByRole('button', { name: 'Más opciones de subtítulos' }).click();
  await page.getByRole('menuitem', { name: 'Dar a todos el estilo del seleccionado' }).click();
  await openTab(page, 'Timeline');
  await seek(page, '0:10');
  // La caja del primero está ahora arriba y es roja.
  const red = async () => {
    for (let x = 0.44; x < 0.56; x += 0.005) {
      const [r, g, b] = await pixel(page, x, 0.2);
      if (r > 200 && g < 60 && b < 60) return true;
    }
    return false;
  };
  await expect.poll(red).toBe(true);
});
