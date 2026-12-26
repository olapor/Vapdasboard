import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createProject, expectAccessible, importFiles, openTab } from './helpers';

const MODEL = 'https://huggingface.co/**';

async function openDialog(page: Page) {
  await openTab(page, 'Subtítulos');
  await page.getByRole('button', { name: 'Subtítulos automáticos', exact: true }).click();
  return page.getByRole('dialog', { name: 'Subtítulos automáticos' });
}

async function projectWithVoice(page: Page) {
  await createProject(page, 'Entrevista');
  await openTab(page, 'Medios');
  await importFiles(page, 'voz.mp3');
  await page.getByRole('button', { name: 'Añadir voz.mp3 a la timeline' }).click();
}

test('avisa de la descarga, y se cancela o se repite si falla', async ({ page }) => {
  await createProject(page, 'Mudo');
  let dialog = await openDialog(page);
  await expect(dialog.getByText('no hay nada que suene')).toBeVisible();
  await expect(dialog.getByRole('button', { name: /^Descargar/ })).toBeDisabled();

  await page.goto('/');
  await projectWithVoice(page);
  const asked: string[] = [];
  await page.route(MODEL, (route) => {
    asked.push(route.request().url());
    return route.abort();
  });
  dialog = await openDialog(page);
  await expect(dialog.getByText('94 MB de huggingface.co')).toBeVisible();
  await expect(dialog.getByLabel('Idioma en el que se habla')).toHaveValue('es');
  await expectAccessible(page);
  // Hasta que no se pide, no se descarga nada.
  expect(asked).toEqual([]);
  await dialog.getByRole('button', { name: 'Descargar 94 MB y empezar' }).click();
  await expect(page.getByText('No se ha podido descargar el modelo de voz')).toBeVisible();
  expect(asked.length).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Descartar el aviso' }).click();

  await page.unroute(MODEL);
  await page.route(MODEL, () => undefined); // No contesta nunca.
  dialog = await openDialog(page);
  await dialog.getByRole('button', { name: /^Descargar/ }).click();
  await expect(page.getByRole('progressbar', { name: /subtítulos automáticos/ })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Cancelar subtítulos automáticos' }).click();
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expect(page.getByText('Este proyecto no tiene subtítulos')).toBeVisible();
});

test('escribe lo que se oye con el modelo de verdad, y luego sin conexión', async ({
  page,
  context,
}) => {
  test.skip(!process.env.CON_MODELO, 'Descarga 94 MB: se pide con CON_MODELO=1');
  test.setTimeout(300_000);
  context.on('requestfailed', (r) => console.log('MAL', r.url(), r.failure()?.errorText));
  context.on('requestfinished', (r) => { if (/hugg|hf|wasm/.test(r.url())) console.log('BIEN', r.url().slice(0, 120)); });
  context.on('request', (r) => { if (/hugg|hf|wasm/.test(r.url())) console.log('PIDE', r.url().slice(0, 120)); });
  page.on('console', (m) => console.log('NAV', m.text().slice(0, 600)));
  await projectWithVoice(page);
  let dialog = await openDialog(page);
  await dialog.getByRole('button', { name: /^Descargar/ }).click();
  const notice = page.getByText(/^Subtítulos automáticos: \d+ subtítulos en la pista/);
  await expect(notice).toBeVisible({ timeout: 40_000 });
  const read = async () => {
    const fields = page.getByRole('textbox', { name: /^Texto del subtítulo/ });
    return Promise.all((await fields.all()).map((field) => field.inputValue()));
  };
  const first = await read();
  console.log(first);
  expect(first.join(' ').toLowerCase()).toContain('arco');
  // El sonido empieza tras tres segundos de silencio.
  const start = page.getByRole('textbox', { name: 'Entrada del subtítulo 1', exact: true });
  await expect(start).toHaveValue(/^00:00:0[23]:/);

  await page.getByRole('button', { name: 'Descartar el aviso' }).click();
  await page.getByRole('button', { name: /^Deshacer/ }).click();
  await expect(page.getByText('Este proyecto no tiene subtítulos')).toBeVisible();
  await context.setOffline(true);
  dialog = await openDialog(page);
  await expect(dialog.getByText('ya está descargado')).toBeVisible();
  await dialog.getByRole('button', { name: 'Empezar' }).click();
  await expect(notice).toBeVisible({ timeout: 100_000 });
  expect(await read()).toEqual(first);

  dialog = await openDialog(page);
  await dialog.getByRole('button', { name: 'Borrar el modelo (94 MB)' }).click();
  await expect(dialog.getByRole('button', { name: /^Descargar/ })).toBeVisible();
});
