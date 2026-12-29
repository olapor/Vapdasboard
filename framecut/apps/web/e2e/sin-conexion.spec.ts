import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createProject, importFiles, openTab, saved } from './helpers';

const ready = (page: Page) =>
  page.waitForFunction(() => navigator.serviceWorker.controller !== null);

test('sin conexión se abre, se edita y se crea', async ({ page, context }) => {
  await createProject(page, 'En el tren');
  const url = page.url();
  await ready(page);
  await context.setOffline(true);

  await page.reload();
  await expect(page).toHaveURL(url);
  await expect(page.getByLabel('Nombre del proyecto')).toHaveValue('En el tren');
  // Importar pone en marcha el lector de vídeo, que está en archivos aparte.
  await importFiles(page, 'h264-aac.mp4');
  await page.getByRole('button', { name: 'Añadir h264-aac.mp4' }).click();
  await saved(page);
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);

  await createProject(page, 'Otro sin red');
  await page.goto('/');
  await expect(page.getByRole('list', { name: 'Tus proyectos' }).getByRole('listitem')).toHaveCount(
    2,
  );
  await page.getByRole('link', { name: 'En el tren' }).click();
  await openTab(page, 'Medios');
  await expect(page.getByRole('button', { name: 'Añadir h264-aac.mp4' })).toBeVisible();
});

test('sin conexión se mantiene el último idioma elegido', async ({ page, context }) => {
  await page.goto('/');
  await ready(page);
  await page.getByRole('combobox', { name: 'Idioma' }).selectOption('en');
  await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(async () => (await (await caches.match('/'))?.text())?.includes('lang="en"')),
    )
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible();
});

test('cumple lo que piden los navegadores para instalarla', async ({ page, request }) => {
  await page.goto('/');
  const session = await page.context().newCDPSession(page);
  await expect
    .poll(async () => (await session.send('Page.getInstallabilityErrors')).installabilityErrors)
    .toEqual([]);
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const { icons } = (await (await request.get(href!)).json()) as { icons: { src: string }[] };
  for (const { src } of icons) expect((await request.get(src)).ok()).toBe(true);
});

test('el botón de instalar aparece cuando se puede y lanza el aviso del navegador', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Proyectos', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Instalar' })).toHaveCount(0);
  await page.evaluate(() => {
    const prompt = () => Promise.resolve(void (document.title = 'instalando'));
    window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt }));
  });
  await page.getByRole('button', { name: 'Instalar' }).click();
  await expect(page).toHaveTitle('instalando');
  await expect(page.getByRole('button', { name: 'Instalar' })).toHaveCount(0);
});
