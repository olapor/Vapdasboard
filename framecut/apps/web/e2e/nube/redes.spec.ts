import { expectAccessible } from '../helpers';
import { expect, newEmail, PASSWORD, signUp, submitCredentials, test } from './helpers';

const clip = `${import.meta.dirname}/../fixtures/h264-aac.mp4`;

test('sin cuenta no se entra, y al registrarse se vuelve a donde se iba', async ({
  page,
  cloud,
}) => {
  for (const path of ['/canal', '/comunidad', '/automatizar']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'Graba. Lo demás lo hago yo.' })).toBeVisible();
  }
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Crear cuenta' }).click();
  const email = newEmail();
  await submitCredentials(page, 'Crear cuenta', email, PASSWORD);
  await expect(page.getByRole('heading', { name: 'Revisa tu correo' })).toBeVisible();
  await page.goto(await cloud.link(email));
  await expect(page).toHaveURL('/automatizar');
  await expect(page.getByRole('button', { name: 'Elegir vídeos' })).toBeVisible();
});

test('se conectan las redes una vez y los vídeos se publican solos', async ({ page, cloud }) => {
  test.skip(cloud.onlyAccounts, 'Necesita las redes encendidas');
  test.setTimeout(120_000);
  await signUp(page, cloud);
  await page.goto('/api/redes/conectar/youtube');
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

  await page.getByRole('button', { name: 'Volver al paso anterior' }).click();
  await page.getByRole('button', { name: 'Volver al paso anterior' }).click();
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

test('con «revisar antes», nada sale hasta dar el visto bueno', async ({ page, cloud }) => {
  test.skip(cloud.onlyAccounts, 'Necesita las redes encendidas');
  test.setTimeout(90_000);
  await signUp(page, cloud);
  await page.goto('/api/redes/conectar/youtube');
  const text = `Revisado ${Date.now()}`;
  await page.getByRole('checkbox', { name: /Publicar en YouTube/ }).check();
  await page.getByLabel('Quién puede verlo').selectOption('Solo yo');
  await page.getByLabel('Texto de la publicación').fill(text);
  await page.getByRole('checkbox', { name: 'Revisar cada vídeo antes de publicarlo' }).check();
  await page.getByRole('button', { name: 'Volver al paso anterior' }).click();
  await page.getByRole('button', { name: 'Volver al paso anterior' }).click();
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Elegir vídeos' }).click();
  await (await picker).setFiles([clip]);
  await page.getByText('Solo a vertical').click();
  await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
  await page.getByRole('button', { name: 'Crear vídeo', exact: true }).click();
  await expect(page.getByText('Listo para revisar')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('Terminado')).toBeVisible();
  const titles = async () => (await cloud.networks()).videos.map(({ snippet }) => snippet['title']);
  expect(await titles()).not.toContain(text);
  await page.getByRole('button', { name: 'Publicar en YouTube' }).click();
  await expect(page.getByText('Publicado', { exact: true })).toBeVisible();
  expect(await titles()).toContain(text);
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
  await context.addInitScript(() => localStorage.setItem('framecut-tutorial', '1'));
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
