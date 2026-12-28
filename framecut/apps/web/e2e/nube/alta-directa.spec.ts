import { expect, newEmail, PASSWORD, submitCredentials, test } from './helpers';

test('sin servicio de correo, la cuenta sirve al momento', async ({ page, cloud, browser }) => {
  test.skip(process.env['SIGNUP_WITHOUT_EMAIL'] !== '1', 'Se confirma por correo');
  const email = newEmail();
  await page.goto('/registro');
  await submitCredentials(page, 'Crear cuenta', email, PASSWORD);
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('link', { name: 'Cuenta' })).toBeVisible();
  expect((await cloud.mail(email)).count).toBe(0);
  expect(
    await cloud.sql(
      'select 1 from public.profiles join auth.users on id = user_id where email = $1',
      [email],
    ),
  ).toHaveLength(1);

  // Otra persona no puede quedarse con esa cuenta ni cambiarle la contraseña.
  const other = await (await browser.newContext({ locale: 'es-ES' })).newPage();
  await other.goto('/registro');
  await submitCredentials(other, 'Crear cuenta', email, 'otra contraseña larga');
  await expect(other.getByRole('main').getByRole('alert')).toContainText('ya tiene cuenta');
  await other.goto('/entrar');
  await submitCredentials(other, 'Entrar', email, PASSWORD);
  await expect(other).toHaveURL('/');
  await other.context().close();
});
