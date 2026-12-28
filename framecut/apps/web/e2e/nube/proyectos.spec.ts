import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Browser, Page } from '@playwright/test';
import { createProject, expectAccessible, fixture, importFiles, saved } from '../helpers';
import { expect, signIn, signUp, test } from './helpers';
import type { Cloud } from './helpers';

const FILE = 'h264-aac.mp4';
const card = (page: Page, name: string) =>
  page.getByRole('listitem').filter({ has: page.getByRole('link', { name, exact: true }) });
const inCloud = (page: Page, name: string) =>
  expect(card(page, name)).toContainText('Guardado en la nube', { timeout: 20_000 });

async function uploadProject(page: Page, name: string, ...files: string[]) {
  await createProject(page, name);
  if (files.length > 0) {
    await importFiles(page, ...files);
    for (const file of files) {
      await page.getByRole('button', { name: `Añadir ${file}` }).click();
    }
  }
  await saved(page);
  await page.goto('/');
  await card(page, name).getByRole('button', { name: 'Subir a la nube' }).click();
  await inCloud(page, name);
}

/** Otro navegador, con el almacén vacío y la misma cuenta. */
async function otherDevice(browser: Browser, email: string) {
  const context = await browser.newContext({ locale: 'es-ES' });
  const page = await context.newPage();
  await signIn(page, email);
  await expect(page).toHaveURL('/');
  return page;
}

const bring = async (page: Page, name: string) => {
  await page.getByRole('button', { name: `Traer a este dispositivo: ${name}` }).click();
  await inCloud(page, name);
};

async function rename(page: Page, from: string, to: string) {
  await page.getByRole('button', { name: `Opciones de ${from}` }).click();
  await page.getByRole('menuitem', { name: 'Cambiar nombre' }).click();
  await page.getByRole('textbox', { name: 'Nombre' }).fill(to);
  await page.getByRole('button', { name: 'Guardar nombre' }).click();
  await expect(card(page, to)).toBeVisible();
}

test('un proyecto con vídeo pasa a otro dispositivo, y los cambios vuelven', async ({
  page,
  browser,
  cloud,
}) => {
  test.setTimeout(90_000);
  const email = await signUp(page, cloud);
  await uploadProject(page, 'Viaje', FILE);
  await expectAccessible(page);

  const other = await otherDevice(browser, email);
  await expect(other.getByRole('heading', { name: 'En la nube, no en este' })).toBeVisible();
  await expectAccessible(other);
  await bring(other, 'Viaje');
  await other.getByRole('link', { name: 'Viaje' }).click();
  await expect(other.getByRole('button', { name: `Añadir ${FILE}` })).toBeVisible();
  // El clip se decodifica desde lo descargado: el monitor muestra imagen, no un aviso.
  await expect(other.getByRole('main').getByRole('alert')).toHaveCount(0);
  await expect(other.getByRole('banner').getByTitle('Guardado en la nube')).toBeVisible();

  // Lo que se edita se sube solo.
  await other.getByLabel('Nombre del proyecto').fill('Viaje a Roma');
  await other.keyboard.press('Enter');
  await saved(other);
  const cloudName = async () => {
    const [row] = await cloud.sql(
      `select p.name from public.projects p join auth.users u on u.id = p.owner_id
       where u.email = $1`,
      [email],
    );
    return row?.['name'];
  };
  await expect.poll(cloudName, { timeout: 20_000 }).toBe('Viaje a Roma');

  await page.reload();
  await expect(card(page, 'Viaje')).toContainText('Hay una versión más nueva en la nube');
  await card(page, 'Viaje').getByRole('button', { name: 'Traer los cambios' }).click();
  await inCloud(page, 'Viaje a Roma');
  await other.context().close();
});

test('si cambia en los dos sitios, no se pierde ninguno', async ({ page, browser, cloud }) => {
  test.setTimeout(90_000);
  const email = await signUp(page, cloud);
  await uploadProject(page, 'Boda');
  const other = await otherDevice(browser, email);
  await bring(other, 'Boda');

  await page.context().setOffline(true);
  await rename(page, 'Boda', 'Boda corta');
  await rename(other, 'Boda', 'Boda larga');
  await inCloud(other, 'Boda larga');
  await page.context().setOffline(false);
  await page.reload();

  await expect(card(page, 'Boda corta')).toContainText('Ha cambiado aquí y en otro dispositivo');
  await expectAccessible(page);
  await card(page, 'Boda corta').getByRole('button', { name: 'Conservar las dos' }).click();
  await inCloud(page, 'Boda larga');
  await expect(card(page, 'Boda corta (este dispositivo)')).toBeVisible();
  await other.context().close();
});

test('quitarlo de la nube borra sus archivos y deja lo de aquí', async ({ page, cloud }) => {
  const email = await signUp(page, cloud);
  await uploadProject(page, 'Efímero', FILE);
  const keys = async () => {
    const rows = await cloud.sql(
      `select a.r2_key from public.assets a join auth.users u on u.id = a.owner_id
       where u.email = $1`,
      [email],
    );
    return rows.map((row) => String(row['r2_key']));
  };
  const [key = ''] = await keys();
  expect(await cloud.objects()).toContain(key);

  await page.getByRole('button', { name: 'Opciones de Efímero' }).click();
  await page.getByRole('menuitem', { name: 'Quitar de la nube' }).click();
  await page.getByRole('button', { name: 'Quitar de la nube' }).click();
  await expect(
    card(page, 'Efímero').getByRole('button', { name: 'Subir a la nube' }),
  ).toBeVisible();
  expect(await keys()).toEqual([]);
  await expect.poll(() => cloud.objects()).not.toContain(key);
});

test('sin sesión no se ven los proyectos, y lo local sigue ahí al entrar', async ({
  page,
  cloud,
}) => {
  await signUp(page, cloud);
  await uploadProject(page, 'Mío');
  await page.goto('/cuenta');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('link', { name: 'Ya tengo cuenta' })).toBeVisible();
  await expect(card(page, 'Mío')).toHaveCount(0);

  // Otra persona en el mismo navegador no hereda la nube de la anterior.
  await signUp(page, cloud);
  await page.goto('/');
  await expect(card(page, 'Mío').getByRole('button', { name: 'Subir a la nube' })).toBeVisible();
});

test.describe('la API', () => {
  const start = async (page: Page, cloud: Cloud) => {
    const email = await signUp(page, cloud);
    const origin = new URL(page.url()).origin;
    const send = (method: string, path: string, data?: unknown, headers = {}) =>
      page.request.fetch(`/api/nube/${path}`, {
        method,
        headers: { origin, ...headers },
        ...(data !== undefined && { data }),
      });
    return { email, send };
  };
  const document = (id = randomUUID()) => ({
    schemaVersion: 2,
    ...{ id, name: 'Por la API', createdAt: new Date().toISOString() },
    settings: {
      ...{ width: 1920, height: 1080, frameRate: { num: 30, den: 1 }, sampleRate: 48000 },
      background: '#000000',
    },
    ...{ assets: {}, tracks: [] },
  });

  test('nadie llega a los proyectos ni a los archivos de otro', async ({
    page,
    browser,
    cloud,
  }) => {
    const ana = await start(page, cloud);
    const mine = document();
    expect((await ana.send('POST', 'proyectos', { document: mine })).status()).toBe(201);
    const assetId = randomUUID();
    const upload = { projectId: mine.id, assetId, name: 'v.mp4', bytes: 100 };
    expect((await ana.send('POST', 'subidas', upload)).ok()).toBe(true);

    const context = await browser.newContext({ locale: 'es-ES' });
    const eva = await start(await context.newPage(), cloud);
    const attempts: [string, string, unknown?][] = [
      ['GET', `proyectos/${mine.id}`],
      ['PUT', `proyectos/${mine.id}`, { document: mine, revision: 1 }],
      ['POST', 'subidas', upload],
      ['POST', `subidas/${assetId}/partes`, { parts: [1] }],
      ['POST', `subidas/${assetId}/completar`, { parts: [{ partNumber: 1, etag: 'a' }] }],
      ['GET', `archivos/${assetId}`],
    ];
    for (const [method, path, data] of attempts) {
      expect([404, 409], `${method} ${path}`).toContain(
        (await eva.send(method, path, data)).status(),
      );
    }
    // Borrar lo que no es suyo no es un error, pero no borra nada.
    await eva.send('DELETE', `proyectos/${mine.id}`);
    await eva.send('DELETE', `subidas/${assetId}`);
    expect(await (await eva.send('GET', 'proyectos')).json()).toEqual({ projects: [] });
    expect(await (await eva.send('GET', `proyectos/${mine.id}/archivos`)).json()).toEqual({
      files: [],
    });
    expect((await ana.send('GET', `proyectos/${mine.id}`)).ok()).toBe(true);
    expect(await (await ana.send('GET', `proyectos/${mine.id}/archivos`)).json()).toEqual({
      files: [{ id: assetId, status: 'uploading' }],
    });

    // La página cree seguir con Ana, pero la sesión ya es de Eva.
    const [row] = await cloud.sql('select id from auth.users where email = $1', [ana.email]);
    const stale = { 'x-framecut-cuenta': String(row?.['id']) };
    expect((await eva.send('POST', 'proyectos', { document: mine }, stale)).status()).toBe(401);
    await context.close();
  });

  test('exige sesión y venir de esta web', async ({ page, cloud, request }) => {
    const { send } = await start(page, cloud);
    expect((await request.get('/api/nube/proyectos')).status()).toBe(401);
    const data = { document: document() };
    const foreign = { origin: 'https://otro.example' };
    expect((await send('POST', 'proyectos', data, foreign)).status()).toBe(403);
    expect((await page.request.post('/api/nube/proyectos', { data })).status()).toBe(403);
    const reply = await send('GET', 'proyectos');
    expect(reply.headers()['cache-control']).toBe('private, no-store');
  });

  test('aplica límites y valida todo en el servidor', async ({ page, cloud }) => {
    const { send } = await start(page, cloud);
    const code = async (reply: ReturnType<typeof send>) => {
      const response = await reply;
      return [response.status(), ((await response.json()) as { error?: string }).error];
    };
    const mine = document();
    const broken = { ...mine, tracks: [{}] };
    expect(await code(send('POST', 'proyectos', { document: broken }))).toEqual([
      422,
      'invalid_document',
    ]);
    const huge = { document: { ...mine, relleno: 'x'.repeat(10 * 1024 ** 2) } };
    expect(await code(send('POST', 'proyectos', huge))).toEqual([413, 'document_too_large']);
    for (let count = 0; count < 5; count += 1) {
      const created = await send('POST', 'proyectos', {
        document: count === 0 ? mine : document(),
      });
      expect(created.status()).toBe(201);
    }
    expect(await code(send('POST', 'proyectos', { document: document() }))).toEqual([
      403,
      'project_limit_reached',
    ]);
    expect(
      await code(send('PUT', `proyectos/${mine.id}`, { document: mine, revision: 9 })),
    ).toEqual([409, 'revision_conflict']);
    const other = document();
    expect(
      await code(send('PUT', `proyectos/${mine.id}`, { document: other, revision: 1 })),
    ).toEqual([422, 'invalid_document']);

    const upload = { projectId: mine.id, assetId: randomUUID(), name: 'v.mp4', bytes: 600_000_000 };
    expect(await code(send('POST', 'subidas', upload))).toEqual([413, 'file_too_large']);
    expect(await code(send('POST', 'subidas', { ...upload, bytes: -1 }))).toEqual([
      422,
      'invalid_request',
    ]);
    expect(await code(send('GET', 'archivos/..%2f..%2fsesion'))).toEqual([422, 'invalid_request']);
  });

  test('un archivo que no es un vídeo se rechaza aunque lo diga', async ({ page, cloud }) => {
    const { send } = await start(page, cloud);
    const mine = document();
    await send('POST', 'proyectos', { document: mine });
    const status = async (content: Buffer) => {
      const assetId = randomUUID();
      const upload = { projectId: mine.id, assetId, name: 'v.mp4', bytes: content.length };
      await send('POST', 'subidas', upload);
      const signed = (await (
        await send('POST', `subidas/${assetId}/partes`, { parts: [1] })
      ).json()) as { parts: [{ url: string }] };
      const url = signed.parts[0].url;
      // La firma fija el tamaño reservado.
      const longer = new Uint8Array(Buffer.concat([content, content]));
      expect((await fetch(url, { method: 'PUT', body: longer })).status).toBe(403);
      const sent = await fetch(url, { method: 'PUT', body: new Uint8Array(content) });
      const parts = [{ partNumber: 1, etag: sent.headers.get('etag') }];
      expect((await send('POST', `subidas/${assetId}/completar`, { parts })).ok()).toBe(true);
      const read = async () => {
        const reply = await send('GET', `proyectos/${mine.id}/archivos`);
        const { files } = (await reply.json()) as { files: { id: string; status: string }[] };
        return files.find(({ id }) => id === assetId)?.status;
      };
      await expect.poll(read, { timeout: 15_000 }).not.toBe('processing');
      return { status: await read(), download: await send('GET', `archivos/${assetId}`) };
    };
    const fake = await status(Buffer.from('<script>alert(1)</script>'.repeat(20)));
    expect(fake.status).toBe('rejected');
    expect(fake.download.status()).toBe(409);
    const real = await status(readFileSync(fixture(FILE)));
    expect(real.status).toBe('ready');
    const { url } = (await real.download.json()) as { url: string };
    expect(new URL(url).searchParams.get('X-Amz-Expires')).toBe('600');
    expect((await fetch(url)).headers.get('content-type')).toBe('video/mp4');
    // Cambiar cualquier dato de la dirección la invalida.
    expect((await fetch(url.replace('video%2Fmp4', 'text%2Fhtml'))).status).toBe(403);
  });
});
