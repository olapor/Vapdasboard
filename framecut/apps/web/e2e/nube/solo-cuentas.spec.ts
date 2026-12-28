import { createProject, expectAccessible, saved } from '../helpers';
import { expect, signUp, test } from './helpers';

/** Solo con las claves de Supabase, que es como se enciende primero: `FRAMECUT_ONLY_ACCOUNTS=1`. */
test('solo con cuentas, lo que falta se pide, sin cobrar', async ({ page, cloud }) => {
  test.skip(!cloud.onlyAccounts, 'Hay más cosas encendidas');
  await page.goto('/');
  await page.getByRole('link', { name: 'Ya tengo cuenta' }).click();
  await expect(page).toHaveURL(/\/entrar/);

  const email = await signUp(page, cloud);
  await expect(page.getByRole('heading', { name: 'Tus proyectos' })).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expectAccessible(page);

  await createProject(page, 'De este dispositivo');
  await saved(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Cuenta' })).toBeVisible();
  await expect(page.getByText('De este dispositivo')).toBeVisible();
  await expect(page.getByText(/a la nube|en la nube/)).toHaveCount(0);

  await page.goto('/planes');
  await expect(page.getByText('Ahora no se te cobra nada')).toHaveCount(3);
  await page.getByRole('button', { name: 'Elegir Creator' }).click();
  await expect(page.getByText('Pedido recibido. No se te ha cobrado nada')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Pedido recibido. No se te ha cobrado nada')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Elegir Creator' })).toHaveCount(0);
  await expectAccessible(page);

  await page.goto('/tienda/youtube');
  await page.getByRole('button', { name: /^Comprar por 6,99/ }).click();
  await expect(page.getByText('Pedido recibido. No se te ha cobrado nada')).toBeVisible();
  await expectAccessible(page);

  await page.goto('/canal');
  await page.getByRole('button', { name: /YouTube/ }).click();
  await expect(page.getByText('Apuntado. Te avisamos por correo')).toBeVisible();
  await expectAccessible(page);

  // El propietario los activa a mano.
  const mine =
    'select item, euros::float8 as euros, id from private.pending_orders() where email = $1';
  const orders = await cloud.sql(mine, [email]);
  expect(orders.map(({ item, euros }) => [item, euros])).toEqual([
    ['plan:creator', 4.99],
    ['shop:youtube', 6.99],
    ['channel:youtube', null],
  ]);
  for (const { id } of orders) await cloud.sql('select private.activate_order($1)', [id]);
  await page.goto('/cuenta');
  await expect(page.getByRole('heading', { name: 'Plan: Creator' })).toBeVisible();
  await page.goto('/tienda/youtube');
  await expect(page.getByText('Ya es tuyo')).toBeVisible();

  await page.goto('/inicio');
  await expect(page.getByRole('link', { name: 'Crear cuenta' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver planes' }).first()).toBeVisible();
  await expectAccessible(page);
});
