import { createProject, expectAccessible, saved } from '../helpers';
import { expect, signUp, test } from './helpers';

test('las pantallas de acceso son accesibles y caben', async ({ page, cloud }) => {
  for (const [path, title] of [
    ['/entrar?aviso=caducado', 'Entrar en FRAMECUT'],
    ['/registro', 'Crear una cuenta'],
    ['/recuperar?aviso=otro-navegador', 'Recuperar la contraseña'],
    ['/planes', 'Planes'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expectAccessible(page);
  }
  await signUp(page, cloud);
  await expectAccessible(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Cuenta' })).toBeVisible();
  await expectAccessible(page);
});

test('en inglés', async ({ page, cloud, context, baseURL }) => {
  expect(cloud.supabaseUrl()).toBeTruthy();
  await context.addCookies([{ name: 'framecut-idioma', value: 'en', url: baseURL ?? '' }]);
  await page.goto('/entrar');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
});

test('un proyecto de la nube cabe en la lista y en la cabecera del editor', async ({
  page,
  cloud,
}) => {
  await signUp(page, cloud);
  await createProject(page, 'Un nombre bastante largo para un proyecto de vídeo');
  await saved(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Subir a la nube' }).click();
  await expect(page.getByText('Guardado en la nube')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('link', { name: /^Un nombre/ }).click();
  await expect(page.getByRole('banner').getByTitle('Guardado en la nube')).toBeVisible();
  await expectAccessible(page);
});
