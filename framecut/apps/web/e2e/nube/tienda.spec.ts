import { expectAccessible } from '../helpers';
import { expect, signUp, test } from './helpers';

test('la tienda enseña una parte, vende y solo entonces abre el resto', async ({ page, cloud }) => {
  await cloud.sql(
    `insert into public.shop_files (product_id, position, kind, title, sample, file_name, body) values
       ('youtube', 1, 'lesson', 'La muestra', true, null, '<h2>Gratis</h2><p>Uno</p>'),
       ('youtube', 2, 'lesson', 'La de pago', false, null, '<h2>Pagado</h2><p>Dos</p>'),
       ('youtube', 3, 'download', 'El archivo', false, 'hoja.csv', 'aG9sYQ==')
     on conflict do nothing`,
  );
  await page.goto('/tienda');
  await expectAccessible(page);
  await page.getByRole('link', { name: /YouTube desde cero/ }).click();
  await expect(page.getByRole('link', { name: /^Entrar para comprar por 6,99/ })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Leer una parte gratis' }).click();
  await expect(page.getByRole('heading', { name: 'Gratis' })).toBeVisible();
  await expectAccessible(page);

  // Sin pagar: ni la lección, ni el archivo, ni con sesión, ni diciendo que se ha pagado.
  const closed = async () => {
    expect((await page.request.get('/tienda/youtube/3/descargar')).status()).toBe(404);
    expect(await (await page.request.get('/tienda/youtube/2')).text()).not.toContain('Pagado');
  };
  await closed();
  await signUp(page, cloud);
  await page.goto('/tienda/youtube?aviso=compra');
  await closed();

  const buy = page.getByRole('button', { name: /^Comprar por 6,99/ });
  await buy.click();
  await expect(page).toHaveURL(/aviso=compra/);
  await expect(buy).toBeVisible();
  await page.getByRole('checkbox').check();
  await buy.click();
  await expect(page.getByText('Ya es tuyo')).toBeVisible();
  await expect(buy).toHaveCount(0);
  await expectAccessible(page);
  await page.getByRole('link', { name: /La de pago/ }).click();
  await expect(page.getByRole('heading', { name: 'Pagado' })).toBeVisible();
  const file = await page.request.get('/tienda/youtube/3/descargar');
  expect(await file.text()).toBe('hola');
  expect(file.headers()['content-disposition']).toContain('hoja.csv');
});
