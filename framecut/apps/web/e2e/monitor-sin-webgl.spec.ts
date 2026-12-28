import { expect, test } from '@playwright/test';
import { createProject, expectAccessible } from './helpers';

// Obliga a un proceso de navegador distinto, sin aceleración ni su sustituto por software.
test.use({
  launchOptions: { args: ['--disable-gpu', '--disable-software-rasterizer', '--disable-webgl2'] },
});

test('sin WebGL 2 lo explica en vez de mostrar una pantalla negra', async ({ page }) => {
  await createProject(page, 'Sin gráficos');
  await expect(page.getByText('le falta WebGL 2')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reproducir' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await expectAccessible(page);
});
