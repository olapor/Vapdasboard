import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { expectAccessible, fixture } from './helpers';

async function choose(page: Page, ...names: string[]) {
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Elegir vídeos' }).click();
  await (await picker).setFiles(names.map(fixture));
}

const probe = (path: string) => {
  const args = ['-v', 'error', '-show_entries', 'stream=codec_name,width,height:format=duration'];
  const text = execFileSync('ffprobe', [...args, '-of', 'json', path], { encoding: 'utf8' });
  const { streams, format } = JSON.parse(text) as {
    streams: { codec_name: string; width?: number; height?: number }[];
    format: { duration: string };
  };
  return { streams, seconds: Number(format.duration) };
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('framecut-tutorial', '1'));
});

test('de dos vídeos salen dos MP4 verticales, y uno se retoca en el editor', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await page.getByRole('link', { name: 'Automatizar vídeos' }).click();
  await choose(page, 'h264-aac.mp4', 'falso.mp4');
  await expect(page.getByRole('heading', { name: '¿Cómo lo quieres?' })).toBeVisible();
  await expectAccessible(page);
  await page.getByText('Solo a vertical').click();
  await page.getByRole('button', { name: 'Más opciones' }).click();
  await page.getByLabel('Titular en los primeros 4 segundos').fill('Mira esto');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Crear 2 vídeos' }).click();

  // El que no se puede leer se explica, y no detiene al otro.
  await expect(page.getByText('No se ha podido')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('Terminado')).toBeVisible({ timeout: 60_000 });
  await expectAccessible(page);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  const path = await (await download).path();
  expect(statSync(path).size).toBeGreaterThan(10_000);
  const { streams } = probe(path);
  expect(streams[0]).toMatchObject({ codec_name: 'h264', width: 1080, height: 1920 });
  expect(streams[1]).toMatchObject({ codec_name: 'aac' });

  await page.getByRole('button', { name: 'Más opciones de h264-aac' }).click();
  await page.getByRole('menuitem', { name: 'Miniatura y textos' }).click();
  const dialog = page.getByRole('dialog', { name: 'Miniatura y textos' });
  const image = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Guardar miniatura' }).click();
  expect((await image).suggestedFilename()).toBe('h264-aac.jpg');
  await expectAccessible(page);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Más opciones de h264-aac' }).click();
  await page.getByRole('menuitem', { name: 'Retocar' }).click();
  await expect(page).toHaveURL(/\/editor\//);
  await expect(page.getByLabel('Nombre del proyecto')).toHaveValue('h264-aac');
  // Al volver, lo que ya estaba hecho sigue ahí.
  await page.goBack();
  await expect(page.getByText('Terminado')).toBeVisible();
});

test('una idea deja la receta preparada, y se recuerda', async ({ page }) => {
  await page.goto('/automatizar');
  await page.getByRole('button', { name: '¿No sabes qué grabar?' }).click();
  await page.getByRole('button', { name: 'Videojuegos' }).click();
  await expectAccessible(page);
  await page.getByRole('button', { name: /Directo a clips/ }).click();
  await expect(page.getByText('Idea preparada: «Lo que pasó en este directo»')).toBeVisible();
  await page.reload();
  await choose(page, 'h264-aac.mp4');
  await expect(page.getByRole('radio', { name: /Largo a clips/ })).toBeChecked();
  await page.getByRole('button', { name: 'Más opciones' }).click();
  await expect(page.getByLabel('Titular en los primeros 4 segundos')).toHaveValue(
    'Lo que pasó en este directo',
  );
});

test.describe('la primera vez', () => {
  test('sale el tutorial, una sola vez, y se puede repetir', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ locale: 'es-ES', ...(baseURL && { baseURL }) });
    const page = await context.newPage();
    await page.goto('/automatizar');
    const tour = page.getByRole('dialog', { name: 'Cómo funciona' });
    await expect(tour).toBeVisible();
    await expectAccessible(page);
    for (let step = 0; step < 3; step++) {
      await tour.getByRole('button', { name: 'Siguiente' }).click();
    }
    await tour.getByRole('button', { name: 'Empezar' }).click();
    await expect(tour).toBeHidden();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Elegir vídeos' })).toBeVisible();
    await expect(tour).toBeHidden();
    await page.getByRole('button', { name: 'Ver el tutorial' }).click();
    await tour.getByRole('button', { name: 'Saltar' }).click();
    await expect(tour).toBeHidden();
    await context.close();
  });
});
