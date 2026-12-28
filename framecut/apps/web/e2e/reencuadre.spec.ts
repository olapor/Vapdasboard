import { expect, test } from '@playwright/test';
import { expectAccessible, fixture } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('framecut-tutorial', '1'));
});

test('busca las caras y, si no hay, lo dice y crea el vídeo centrado', async ({ page }) => {
  test.setTimeout(90_000);
  const failures: string[] = [];
  page.on('console', (message) => message.type() === 'error' && failures.push(message.text()));
  await page.goto('/automatizar');
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Elegir vídeos' }).click();
  await (await picker).setFiles(fixture('h264-aac.mp4'));
  await page.getByText('Solo a vertical').click();
  await page.getByRole('button', { name: 'Más opciones' }).click();
  await page.getByLabel('Encaje').selectOption({ label: 'Seguir a quien habla' });
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Crear vídeo' }).click();
  await expect(page.getByText('Terminado')).toBeVisible({ timeout: 60_000 });
  // El detector ha funcionado: si hubiera fallado, habría un error en la consola.
  await expect(page.getByText('No se ha encontrado ninguna cara clara')).toBeVisible();
  expect(failures).toEqual([]);
});
