import { expect, signUp, test } from './helpers';

const clip = `${import.meta.dirname}/../fixtures/h264-aac.mp4`;

test('se conectan las redes una vez y los vídeos se publican solos', async ({ page, cloud }) => {
  test.skip(cloud.onlyAccounts, 'Necesita las redes encendidas');
  test.setTimeout(120_000);
  await signUp(page, cloud);
  await page.goto('/automatizar');
  await page.getByRole('button', { name: /Publicar/ }).click();
  await page.getByRole('link', { name: 'Conectar YouTube' }).click();
  await expect(page.getByText('Cuenta conectada')).toBeVisible();
  await page.getByRole('link', { name: 'Conectar TikTok' }).click();
  const tiktok = page.getByRole('checkbox', { name: 'Publicar en TikTok: @pruebas' });
  await expect(tiktok).toBeVisible();

  // En la base de datos no hay ningún permiso legible.
  const rows = await cloud.sql('select sealed from public.social_connections');
  expect(rows.length).toBeGreaterThanOrEqual(2);
  for (const { sealed } of rows) expect(String(sealed)).not.toContain('permiso');

  await tiktok.check();
  await page.getByRole('checkbox', { name: 'Publicar en YouTube: Canal de pruebas' }).check();
  await page.getByRole('checkbox', { name: 'Programar la publicación' }).check();
  await page.getByLabel('Texto de la publicación').fill('Mira esto\n{nombre} #prueba');

  await page.getByRole('button', { name: /Vídeos/ }).click();
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Elegir vídeos' }).click();
  await (await picker).setFiles([clip]);
  await page
    .getByRole('button', { name: /Estilo/ })
    .first()
    .click();
  await page.getByText('Solo a vertical').click();
  await page.getByRole('button', { name: 'Siguiente: publicar' }).click();

  // TikTok no deja decidir por la persona quién lo ve.
  await page.getByRole('button', { name: 'Crear y publicar' }).click();
  await expect(page.getByText('Elige quién puede ver los vídeos')).toBeVisible();
  await page.getByLabel('Quién puede verlo').selectOption('Todo el mundo');
  await page.getByRole('checkbox', { name: 'Comentarios' }).check();
  await expect(page.getByRole('checkbox', { name: 'Dúos' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Crear y publicar' }).click();

  await expect(page.getByText(/^Programado: .*18:00/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('Publicado', { exact: true })).toBeVisible();
  const { videos, posts } = await cloud.networks();
  const video = videos.find(({ snippet }) => snippet['title'] === 'Mira esto');
  const post = posts.find(({ info }) => info['title'] === 'Mira esto\nh264-aac #prueba');
  expect(video?.bytes).toBe(video?.expected);
  expect(String(video?.snippet['description'])).toContain('h264-aac #prueba');
  expect(video?.status).toMatchObject({ privacyStatus: 'private' });
  expect(new Date(String(video?.status['publishAt'])).getTime()).toBeGreaterThan(Date.now());
  expect(post).toMatchObject({
    info: { privacy_level: 'PUBLIC_TO_EVERYONE', disable_comment: false, disable_duet: true },
  });
  expect(post?.bytes).toBe(post?.total);
});

test('nadie usa la cuenta conectada de otra persona', async ({ page, cloud, browser }) => {
  test.skip(cloud.onlyAccounts, 'Necesita las redes encendidas');
  await signUp(page, cloud);
  await page.goto('/api/redes/conectar/youtube');
  await expect(page.getByText('Cuenta conectada')).toBeVisible();
  const { accounts } = (await (await page.request.get('/api/redes')).json()) as {
    accounts: { id: string }[];
  };
  const id = accounts[0]?.id ?? '';

  const context = await browser.newContext({ locale: 'es-ES' });
  const other = await context.newPage();
  expect((await other.request.get('/api/redes')).status()).toBe(401);
  await signUp(other, cloud);
  expect(await (await other.request.get('/api/redes')).json()).toEqual({ accounts: [] });
  expect((await other.request.get(`/api/redes/${id}/opciones`)).status()).toBe(404);
  // Volver con un código sin haber empezado aquí no conecta nada.
  await other.goto('/api/redes/volver/youtube?code=robado&state=inventado');
  await expect(other.getByText('No se ha conectado ninguna cuenta')).toBeVisible();
  await context.close();
});
