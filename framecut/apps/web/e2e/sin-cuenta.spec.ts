import { expect, test } from '@playwright/test';
import { expectAccessible } from './helpers';

test('sin claves no hay rastro de cuentas, y la aplicación no pregunta por ellas', async ({
  page,
  request,
}) => {
  const asked: string[] = [];
  page.on('request', (sent) => asked.push(new URL(sent.url()).pathname));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Crea tu primer proyecto' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Entrar|Cuenta/ })).toHaveCount(0);
  expect(asked.filter((path) => path.startsWith('/api/'))).toEqual([]);
  expect((await request.get('/api/sesion')).status()).toBe(404);
  expect((await request.get('/auth/volver?code=x')).status()).toBe(404);
  expect((await request.post('/api/stripe/webhook', { data: {} })).status()).toBe(404);
});

test('las páginas de cuenta explican que no hacen falta', async ({ page }) => {
  for (const path of [
    '/entrar',
    '/registro',
    '/recuperar',
    '/recuperar/nueva',
    '/cuenta',
    '/planes',
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading')).toHaveText('FRAMECUT funciona sin cuenta');
    await expect(page.getByRole('textbox')).toHaveCount(0);
  }
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Ir a Proyectos' }).click();
  await expect(page).toHaveURL('/');
});
