import type { Page } from '@playwright/test';
import { expectAccessible } from '../helpers';
import { expect, signUp, test } from './helpers';

const photo = `${import.meta.dirname}/../fixtures/foto.jpg`;

async function join(page: Page, alias: string) {
  await page.goto('/comunidad');
  await page.getByRole('textbox', { name: 'Alias' }).fill(alias);
  await page.getByRole('checkbox', { name: 'He leído las normas y las acepto' }).check();
  await page.getByRole('button', { name: 'Unirme a la comunidad' }).click();
  await expect(page.getByRole('group', { name: 'Apartados de la comunidad' })).toBeVisible();
}

test('se vota una miniatura, se usa una receta y se denuncia', async ({ page, cloud, browser }) => {
  test.setTimeout(90_000);
  const tag = String(Date.now()).slice(-8);
  await signUp(page, cloud);
  await join(page, `ana${tag}`);
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Crear votación' }).first().click();
  await page.getByText('Dos miniaturas').click();
  for (const side of ['A', 'B']) {
    const picker = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: `Elegir miniatura ${side}` }).click();
    await (await picker).setFiles([photo]);
    await expect(page.getByRole('button', { name: `Cambiar miniatura ${side}` })).toBeVisible();
  }
  await page.getByLabel('Pregunta').fill(`Duda ${tag}`);
  await page.getByLabel('Nicho').last().selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Publicar votación' }).click();
  await expect(page.getByText(`Duda ${tag}`)).toBeVisible();
  // Ninguna tabla queda abierta sin permisos por fila.
  const [stored] = await cloud.sql(
    "select bool_and(relrowsecurity) as ok from pg_class where relname like 'community%' and relkind = 'r'",
  );
  expect(stored?.['ok']).toBe(true);

  await page
    .getByRole('group', { name: 'Apartados de la comunidad' })
    .getByRole('button', { name: 'Recetas' })
    .click();
  await page.getByRole('button', { name: 'Compartir mi receta' }).first().click();
  await page.getByLabel('Nombre de la receta').fill(`Receta ${tag}`);
  await page.getByLabel('Para qué sirve').fill('Para hablar a cámara');
  await page.getByRole('button', { name: 'Publicar receta' }).click();
  await expect(page.getByText(`Receta ${tag}`).first()).toBeVisible();

  const context = await browser.newContext({
    locale: 'es-ES',
    viewport: { width: 390, height: 844 },
  });
  const other = await context.newPage();
  await signUp(other, cloud);
  await join(other, `luis${tag}`);
  await expect(other.getByText(`Duda ${tag}`)).toBeVisible();
  await expect(other.getByRole('progressbar')).toHaveCount(0);
  await expectAccessible(other);
  await other.waitForTimeout(500);
  await other.getByRole('button', { name: 'Opción A' }).click();
  await expect(other.getByRole('progressbar', { name: 'Opción A' })).toHaveAttribute(
    'aria-valuenow',
    '100',
  );

  await other
    .getByRole('group', { name: 'Apartados de la comunidad' })
    .getByRole('button', { name: 'Recetas' })
    .click();
  await other.getByRole('button', { name: new RegExp(`Opciones de .*Receta ${tag}`) }).click();
  await other.getByRole('menuitem', { name: 'Denunciar' }).click();
  const dialog = other.getByRole('dialog', { name: 'Denunciar publicación' });
  await dialog.getByRole('radio').first().check();
  await dialog.getByRole('button', { name: 'Enviar denuncia' }).click();
  await expect(other.getByText(`Receta ${tag}`)).toHaveCount(0);
  await context.close();

  await page.getByRole('button', { name: `Usar receta: Receta ${tag}` }).click();
  await expect(page).toHaveURL('/automatizar');
});
