import { expect, test } from '@playwright/test';
import { expectAccessible } from './helpers';

test('la presentación explica el editor, lleva a él y no ofrece cuentas que no hay', async ({
  page,
}, testInfo) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Qué es FRAMECUT' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Edita vídeo sin instalar nada',
  );
  await expectAccessible(page);

  // Las capturas existen, se ven y no deforman ni desbordan la página.
  const pictures = page.getByRole('main').getByRole('img');
  await expect(pictures).toHaveCount(3);
  for (const picture of await pictures.all()) {
    await picture.scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        picture.evaluate((element) => {
          const { naturalWidth, naturalHeight, width, height } = element as HTMLImageElement;
          return naturalWidth > 0 && Math.abs(naturalWidth / naturalHeight - width / height) < 0.02;
        }),
      )
      .toBe(true);
  }
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);

  await expect(page.getByRole('link', { name: /cuenta|planes/i })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('inicio.png'), fullPage: true });
  await page.getByRole('link', { name: 'Empezar a editar' }).first().click();
  await expect(page.getByRole('heading', { name: 'Proyectos', exact: true })).toBeVisible();
});

test.describe('en inglés', () => {
  test.use({ locale: 'en-GB' });
  test('la presentación sale en inglés', async ({ page }) => {
    await page.goto('/inicio');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Edit video without installing anything',
    );
  });
});
