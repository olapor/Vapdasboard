import { createProject, expectAccessible, saved } from '../helpers';
import { expect, signUp, test } from './helpers';

/** Solo con las claves de Supabase, que es como se enciende primero: `FRAMECUT_ONLY_ACCOUNTS=1`. */
test('solo con cuentas, no se ofrece nada de lo que falta', async ({ page, cloud }) => {
  test.skip(!cloud.onlyAccounts, 'Hay más cosas encendidas');
  await page.goto('/');
  await page.getByRole('link', { name: 'Ya tengo cuenta' }).click();
  await expect(page).toHaveURL(/\/entrar/);

  await signUp(page, cloud);
  await expect(page.getByRole('heading', { name: 'Tus proyectos' })).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('link', { name: 'Ver planes' })).toHaveCount(0);
  await expectAccessible(page);

  await createProject(page, 'De este dispositivo');
  await saved(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Cuenta' })).toBeVisible();
  await expect(page.getByText('De este dispositivo')).toBeVisible();
  await expect(page.getByText(/a la nube|en la nube/)).toHaveCount(0);

  await page.goto('/planes');
  await expect(page.getByText('La nube todavía no está disponible')).toBeVisible();
  await expect(page.getByText('Precio por decidir')).toHaveCount(3);
  await expect(page.getByRole('main').getByRole('button')).toHaveCount(0);
  await expectAccessible(page);

  await page.goto('/inicio');
  await expect(page.getByRole('link', { name: 'Crear cuenta' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver planes' })).toHaveCount(0);
  await expectAccessible(page);
});
