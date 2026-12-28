import { expectAccessible } from '../helpers';
import { expect, signUp, test } from './helpers';

test('se activa Face ID, se pide al volver a abrir y sirve para entrar', async ({
  page,
  cloud,
  context,
}) => {
  const devtools = await context.newCDPSession(page);
  await devtools.send('WebAuthn.enable');
  const { authenticatorId } = await devtools.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await signUp(page, cloud);
  await page.goto('/automatizar');
  await page.getByRole('button', { name: 'Activar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Activar', exact: true })).toHaveCount(0);

  // Dentro de la misma apertura no se vuelve a pedir.
  await page.reload();
  await expect(page.getByRole('heading', { name: '¿Qué vídeo quieres editar?' })).toBeVisible();

  // Cerrar la aplicación borra lo de la pestaña, no la sesión.
  const reopen = async (path: string) => {
    await page.evaluate(() => sessionStorage.clear());
    await page.goto(path);
  };
  await reopen('/');
  await expect(page.getByRole('heading', { name: 'Hola otra vez' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Proyectos', exact: true })).toHaveCount(0);
  await expectAccessible(page);

  // Si no reconoce la cara, no se entra.
  await devtools.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false });
  await page.getByRole('button', { name: /^Entrar con/ }).click();
  await expect(page.getByRole('heading', { name: 'Hola otra vez' })).toBeVisible();
  // El mismo intento sigue esperando, como en un teléfono: basta con que ahora la reconozca.
  await devtools.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true });
  await expect(page.getByRole('heading', { name: 'Proyectos', level: 1 })).toBeVisible();

  // También con la sesión cerrada, sin escribir nada.
  await page.goto('/cuenta');
  await expect(page.getByRole('button', { name: 'Quitar' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByRole('link', { name: 'Ya tengo cuenta' })).toBeVisible();
  await page.goto('/entrar?seguir=/automatizar');
  await expectAccessible(page);
  await page.getByRole('button', { name: /^Entrar con/ }).click();
  await expect(page).toHaveURL(/\/automatizar$/);
  await expect(page.getByRole('heading', { name: '¿Qué vídeo quieres editar?' })).toBeVisible();

  // Quitada de la cuenta, deja de valer.
  await page.goto('/cuenta');
  await page.getByRole('button', { name: 'Quitar' }).click();
  await expect(page.getByRole('button', { name: 'Quitar' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await page.goto('/entrar');
  await page.getByRole('button', { name: /^Entrar con/ }).click();
  await expect(page.getByText(/usa tu contraseña|ya no vale/)).toBeVisible();
});
