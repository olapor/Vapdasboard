import { expect, test } from '@playwright/test';
import { expectAccessible } from './helpers';

test.use({
  launchOptions: {
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
  permissions: ['camera', 'microphone'],
});

test('se lee un guion mirando a la cámara y lo grabado pasa a editarse', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => localStorage.setItem('framecut-tutorial', '1'));
  await page.goto('/automatizar');
  await page.getByRole('button', { name: 'Leer un guion y grabar' }).click();
  await page.getByRole('textbox', { name: 'Tu guion' }).fill('Hola. '.repeat(60));
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Abrir la cámara' }).click();
  await expect(page.getByRole('region', { name: 'Guion' })).toBeVisible();
  await page.getByRole('button', { name: 'Empezar a grabar' }).click();
  await page.getByRole('button', { name: 'Parar de grabar' }).waitFor({ timeout: 10_000 });
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'Parar de grabar' }).click();
  await expect(page.getByLabel('Tu vídeo')).toBeVisible({ timeout: 15_000 });
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Usar este vídeo' }).click();
  await expect(page.getByRole('heading', { name: '¿Cómo lo quieres?' })).toBeVisible();
  await page.getByText('Solo a vertical').click();
  await page.getByRole('button', { name: 'Crear vídeo' }).click();
  await expect(page.getByText('Terminado')).toBeVisible({ timeout: 60_000 });
});
