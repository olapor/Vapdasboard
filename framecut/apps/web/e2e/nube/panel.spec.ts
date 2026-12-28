import type { Page } from '@playwright/test';
import { expect, signIn, signUp, submitCredentials, test } from './helpers';
import type { Cloud } from './helpers';

async function owner(page: Page, cloud: Cloud) {
  const email = await signUp(page, cloud);
  await cloud.sql('insert into private.admins select id from auth.users where email = $1', [email]);
  return email;
}

test('para quien no administra, el panel no existe', async ({ page, cloud }) => {
  await page.goto('/panel');
  await expect(page).toHaveURL('/entrar?seguir=/panel');
  await signUp(page, cloud);
  await expect(page.getByRole('link', { name: 'Panel de control' })).toHaveCount(0);
  for (const path of ['/panel', '/panel/usuarios', '/panel/denuncias'])
    expect((await page.goto(path))?.status()).toBe(404);
});

test('ver y cambiar una cuenta', async ({ page, cloud, browser }) => {
  const customer = await (await browser.newContext({ locale: 'es-ES' })).newPage();
  const email = await signUp(customer, cloud);
  await cloud.sql(
    "select public.request_order(id, 'plan:pro', 999) from auth.users where email = $1",
    [email],
  );
  await owner(page, cloud);
  await page.goto('/cuenta');
  await page.getByRole('link', { name: 'Panel de control' }).click();
  const order = page.getByRole('listitem').filter({ hasText: email });
  await expect(order).toContainText('Plan Pro');
  await order.getByRole('button', { name: 'Activar' }).click();
  await expect(order).toHaveCount(0);
  await customer.goto('/cuenta');
  await expect(customer.getByRole('heading', { name: 'Plan: Pro' })).toBeVisible();

  await page.getByRole('link', { name: 'Usuarios' }).click();
  await page.getByRole('searchbox').fill(email.toUpperCase());
  await page.getByRole('button', { name: 'Buscar' }).click();
  await page.getByRole('link', { name: email }).click();
  await expect(page.getByRole('heading', { name: email })).toBeVisible();

  await page.getByLabel('Nombre').fill('Ana');
  await page.getByRole('button', { name: 'Guardar nombre' }).click();
  await expect(page.getByText('Nombre cambiado.')).toBeVisible();
  await page.getByRole('combobox', { name: 'Plan' }).selectOption('studio');
  await page.getByRole('button', { name: 'Cambiar plan' }).click();
  await expect(page.getByText('Plan cambiado.')).toBeVisible();
  await customer.goto('/cuenta');
  await expect(customer.getByRole('heading', { name: 'Plan: Studio' })).toBeVisible();
  await expect(customer.getByLabel('Nombre')).toHaveValue('Ana');

  // El enlace deja elegir contraseña una sola vez.
  await page.getByRole('button', { name: 'Crear enlace de contraseña' }).click();
  const link = await page.getByLabel('Enlace').inputValue();
  const visitor = await (await browser.newContext({ locale: 'es-ES' })).newPage();
  await visitor.goto(link);
  await visitor.getByRole('button', { name: 'Continuar' }).click();
  await expect(visitor).toHaveURL('/recuperar/nueva');
  await visitor.getByLabel(/contraseña/i).fill('otra frase distinta');
  await visitor.getByRole('main').getByRole('button').last().click();
  await expect(visitor).toHaveURL(/\/cuenta/);
  await visitor.context().clearCookies();
  await visitor.goto(link);
  await visitor.getByRole('button', { name: 'Continuar' }).click();
  await expect(visitor).toHaveURL('/recuperar?aviso=caducado');

  await page.getByRole('button', { name: 'Bloquear cuenta', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Desbloquear cuenta' })).toBeVisible();
  await signIn(visitor, email, 'otra frase distinta');
  await expect(visitor.getByRole('main').getByRole('alert')).toContainText('bloqueada');
  await page.getByRole('button', { name: 'Desbloquear cuenta' }).click();
  await expect(page.getByRole('button', { name: 'Bloquear cuenta', exact: true })).toBeVisible();
  await submitCredentials(visitor, 'Entrar', email, 'otra frase distinta');
  await expect(visitor).toHaveURL('/');

  await page.getByText('Borrar la cuenta').click();
  const remove = page.getByRole('button', { name: 'Borrar para siempre' });
  await page.getByLabel('Correo de la cuenta').fill('otra@pruebas.example');
  await remove.click();
  await expect(page.getByText('Ese no es el correo de esta cuenta.')).toBeVisible();
  await page.getByLabel('Correo de la cuenta').fill(email);
  await remove.click();
  await expect(page).toHaveURL('/panel/usuarios');
  expect(await cloud.sql('select 1 from auth.users where email = $1', [email])).toHaveLength(0);
  await customer.context().close();
  await visitor.context().close();
});

test('cabe en el móvil', async ({ page, cloud }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  const email = await owner(page, cloud);
  for (const path of ['/panel', '/panel/usuarios', '/panel/denuncias']) {
    await page.goto(path);
    await expect(page.getByRole('navigation', { name: 'Panel' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  }
  await page.goto('/panel/usuarios');
  await page.getByRole('link', { name: email }).click();
  await expect(page.getByRole('heading', { name: email })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await page.screenshot({ path: test.info().outputPath('cuenta.png'), fullPage: true });
  await page.goto('/panel');
  await page.screenshot({ path: test.info().outputPath('panel.png'), fullPage: true });
});
