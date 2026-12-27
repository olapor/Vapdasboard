import type { Page } from '@playwright/test';
import { expect, newEmail, PASSWORD, signIn, signUp, submitCredentials, test } from './helpers';

const alert = (page: Page) => page.getByRole('main').getByRole('alert');
const session = async (page: Page) => (await page.request.get('/api/sesion')).json();

test('alta con confirmación, salida y entrada', async ({ page, cloud }) => {
  const email = newEmail();
  await page.goto('/registro');
  await submitCredentials(page, 'Crear cuenta', email, PASSWORD);
  await expect(page.getByRole('heading', { name: 'Revisa tu correo' })).toBeVisible();
  expect(await session(page)).toEqual({ account: null });

  await signIn(page, email);
  await expect(alert(page)).toContainText('Falta confirmar tu correo');

  await page.goto(await cloud.link(email));
  await expect(page).toHaveURL('/cuenta?aviso=confirmado');
  await expect(page.getByText(email)).toBeVisible();
  // La base de datos ha creado el perfil al darse de alta.
  const rows = await cloud.sql(
    'select 1 from public.profiles join auth.users on id = user_id where email = $1',
    [email],
  );
  expect(rows).toHaveLength(1);

  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL('/');
  expect(await session(page)).toEqual({ account: null });
  await page.goto('/cuenta');
  await expect(page).toHaveURL('/entrar?seguir=/cuenta');
  await submitCredentials(page, 'Entrar', email, 'otra contraseña');
  await expect(alert(page)).toHaveText('El correo o la contraseña no son correctos.');
  await expect(page.getByLabel('Correo')).toHaveValue(email);
  await submitCredentials(page, 'Entrar', email, PASSWORD);
  await expect(page).toHaveURL('/cuenta');
});

test('el correo se puede confirmar desde otro dispositivo', async ({ page, cloud, browser }) => {
  const email = newEmail();
  await page.goto('/registro');
  await submitCredentials(page, 'Crear cuenta', email, PASSWORD);
  const link = await cloud.link(email);
  const context = await browser.newContext({ locale: 'es-ES' });
  const other = await context.newPage();
  await other.goto(link);
  await expect(other).toHaveURL(/\/entrar\?aviso=confirmado/);
  await expect(other.getByRole('status')).toHaveText('Correo confirmado. Ya puedes entrar.');
  await signIn(other, email);
  await expect(other).toHaveURL('/');
  await expect(other.getByRole('link', { name: 'Cuenta' })).toBeVisible();

  // El enlace solo sirve una vez.
  await page.goto(link);
  await expect(alert(page)).toContainText('ha caducado o ya se había usado');
  await context.close();
});

test('no revela si un correo tiene cuenta', async ({ page, browser, cloud }) => {
  const known = await signUp(page, cloud);
  const context = await browser.newContext({ locale: 'es-ES' });
  const visitor = await context.newPage();
  const answers = async (email: string) => {
    const seen: (string | null)[] = [];
    await visitor.goto('/registro');
    await submitCredentials(visitor, 'Crear cuenta', email, PASSWORD);
    await expect(visitor.getByRole('heading', { name: 'Revisa tu correo' })).toBeVisible();
    seen.push(await visitor.getByRole('main').textContent());
    await signIn(visitor, email, 'no es esta');
    await expect(alert(visitor)).toBeVisible();
    seen.push(await alert(visitor).textContent());
    // Dos veces seguidas: el límite de envíos solo salta con cuentas que existen.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await visitor.goto('/recuperar');
      await visitor.getByLabel('Correo').fill(email);
      await visitor.getByRole('button', { name: 'Enviar enlace' }).click();
      await expect(visitor.getByRole('heading', { name: 'Revisa tu correo' })).toBeVisible();
      seen.push(await visitor.getByRole('main').textContent());
    }
    return seen.map((text) => text?.replaceAll(email, '·'));
  };
  const unknown = newEmail();
  expect(await answers(known)).toEqual(await answers(unknown));
  await context.close();
});

test('recuperar la contraseña cierra las demás sesiones', async ({ page, browser, cloud }) => {
  const email = await signUp(page, cloud);
  const context = await browser.newContext({ locale: 'es-ES' });
  const other = await context.newPage();
  await other.goto('/recuperar');
  await other.getByLabel('Correo').fill(email);
  await other.getByRole('button', { name: 'Enviar enlace' }).click();
  const link = await cloud.link(email, 2);

  await other.goto(link);
  await expect(other).toHaveURL('/recuperar/nueva');
  await other.getByLabel('Contraseña nueva').fill('otra frase de paso');
  await other.getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(other).toHaveURL('/cuenta?aviso=contrasena');

  await page.goto('/cuenta');
  await expect(page).toHaveURL('/entrar?seguir=/cuenta');
  await submitCredentials(page, 'Entrar', email, PASSWORD);
  await expect(alert(page)).toHaveText('El correo o la contraseña no son correctos.');
  await submitCredentials(page, 'Entrar', email, 'otra frase de paso');
  await expect(page).toHaveURL('/cuenta');
  await context.close();
});

test('una sesión normal no permite cambiar la contraseña sin la actual', async ({
  page,
  cloud,
}) => {
  const email = await signUp(page, cloud);
  await page.goto('/recuperar/nueva');
  await expect(page).toHaveURL('/recuperar?aviso=caducado');

  await page.goto('/cuenta');
  const change = async (current: string) => {
    await page.getByLabel('Contraseña actual').fill(current);
    await page.getByLabel('Contraseña nueva').fill('otra frase de paso');
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();
  };
  await change('no es esta');
  await expect(alert(page)).toHaveText('La contraseña actual no es correcta.');
  await change(PASSWORD);
  await expect(page.getByRole('status')).toContainText('Contraseña cambiada');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL('/');
  await signIn(page, email, 'otra frase de paso');
  await expect(page).toHaveURL('/');
});

test('la cookie de sesión no la puede leer una página ni otra web', async ({
  page,
  cloud,
  context,
}) => {
  await signUp(page, cloud);
  const cookies = (await context.cookies()).filter(({ name }) =>
    name.startsWith('framecut-sesion'),
  );
  expect(cookies.length).toBeGreaterThan(0);
  for (const cookie of cookies) expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax' });
  expect(await page.evaluate(() => document.cookie)).not.toContain('framecut-sesion');
  // Ninguna clave ni testigo llega al navegador.
  const html = await page.content();
  for (const secret of ['sb_secret_', 'sb_publishable_', 'eyJ', 'access_token']) {
    expect(html).not.toContain(secret);
  }
});

test('una sesión caducada se renueva sola, y una inventada no vale', async ({
  page,
  cloud,
  context,
}) => {
  const email = await signUp(page, cloud);
  const [cookie] = (await context.cookies()).filter(({ name }) => name === 'framecut-sesion');
  if (!cookie) throw new Error('La sesión no cabe en una cookie');
  const decode = (value: string) =>
    JSON.parse(Buffer.from(value.replace('base64-', ''), 'base64url').toString()) as {
      expires_at: number;
      access_token: string;
    };
  const encode = (value: object) =>
    `base64-${Buffer.from(JSON.stringify(value)).toString('base64url')}`;
  const stored = decode(cookie.value);
  await context.addCookies([{ ...cookie, value: encode({ ...stored, expires_at: 1 }) }]);
  expect(await session(page)).toMatchObject({ account: { email } });
  const [renewed] = (await context.cookies()).filter(({ name }) => name === 'framecut-sesion');
  expect(decode(renewed?.value ?? '').expires_at).toBeGreaterThan(Date.now() / 1000);

  const [header = '', payload = ''] = stored.access_token.split('.');
  const forged = { ...stored, access_token: `${header}.${payload}.${'A'.repeat(43)}` };
  await context.addCookies([{ ...cookie, value: encode(forged) }]);
  expect(await session(page)).toEqual({ account: null });
  await page.goto('/cuenta');
  await expect(page).toHaveURL('/entrar?seguir=/cuenta');
});

test('después de entrar no se puede acabar en otra web', async ({ page, cloud }) => {
  const email = await signUp(page, cloud);
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL('/');
  for (const target of ['https://otro.example/', '//otro.example', '/\\otro.example']) {
    await page.goto(`/entrar?seguir=${encodeURIComponent(target)}`);
    await submitCredentials(page, 'Entrar', email, PASSWORD);
    await expect(page).toHaveURL('/');
    await page.goto('/cuenta');
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL('/');
  }
  const response = await page.request.get(
    `/auth/volver?para=google&seguir=${encodeURIComponent('https://otro.example')}`,
    { maxRedirects: 0 },
  );
  expect(response.headers()['location']).toBe(new URL('/entrar?aviso=google', page.url()).href);
});

test('Google aparece porque está activado, y pide volver a esta web', async ({ page, cloud }) => {
  await page.goto('/entrar?seguir=/planes');
  // Se intercepta antes de salir a internet: aquí no hay cuenta de Google con la que entrar.
  const request = page.waitForRequest((candidate) =>
    candidate.url().startsWith(`${cloud.supabaseUrl()}/auth/v1/authorize`),
  );
  await page.route(`${cloud.supabaseUrl()}/**`, (route) => route.abort());
  await page.getByRole('button', { name: 'Continuar con Google' }).click();
  const { searchParams } = new URL((await request).url());
  expect(searchParams.get('provider')).toBe('google');
  expect(searchParams.get('code_challenge')).toBeTruthy();
  expect(searchParams.get('redirect_to')).toBe(
    new URL('/auth/volver?para=google&seguir=%2Fplanes', page.url()).href,
  );
});

test('el modo sin conexión no guarda nada de la sesión', async ({ page, cloud, context }) => {
  const email = await signUp(page, cloud);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Cuenta' })).toBeVisible();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.goto('/cuenta');
  await expect(page.getByText(email)).toBeVisible();
  const cached = await page.evaluate(async () => {
    const found: { path: string; text: string }[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        const path = new URL(request.url).pathname;
        if (path.startsWith('/_next/static/')) continue;
        found.push({ path, text: (await (await cache.match(request))?.text()) ?? '' });
      }
    }
    return found;
  });
  expect(cached.map(({ path }) => path).sort()).toEqual(['/', '/editor/sin-conexion']);
  for (const { text } of cached) expect(text).not.toContain(email);

  // Sin conexión, la cuenta lleva a los proyectos.
  await context.setOffline(true);
  await page.goto('/cuenta');
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { name: 'Proyectos', exact: true })).toBeVisible();
});

test('si se publica otra versión con el formulario abierto, la página se actualiza sola', async ({
  page,
}) => {
  await page.goto('/registro');
  let stale = true;
  await page.route('**/registro', (route) => {
    if (route.request().method() !== 'POST' || !stale) return route.fallback();
    stale = false;
    return route.fulfill({ status: 404, headers: { 'x-nextjs-action-not-found': '1' }, body: '' });
  });
  const reloaded = page.waitForEvent('load');
  await submitCredentials(page, 'Crear cuenta', newEmail(), PASSWORD);
  await reloaded;
  await submitCredentials(page, 'Crear cuenta', newEmail(), PASSWORD);
  await expect(page.getByRole('heading', { name: 'Revisa tu correo' })).toBeVisible();
});
