import { expectAccessible } from '../helpers';
import { expect, signUp, test } from './helpers';

const clip = `${import.meta.dirname}/../fixtures/h264-aac.mp4`;

test('el canal se lleva desde aquí: se consulta, se cambia y se contesta', async ({
  page,
  cloud,
}) => {
  test.skip(cloud.onlyAccounts, 'Necesita las redes encendidas');
  test.setTimeout(120_000);
  await signUp(page, cloud);
  await page.goto('/canal');
  await page.getByRole('link', { name: 'Conectar YouTube' }).click();
  await expect(page).toHaveURL('/canal');
  await expect(page.getByRole('heading', { name: 'Canal de pruebas' })).toBeVisible();
  await expect(page.getByText(/1\.?234/).first()).toBeVisible();

  const title = `Vídeo del canal ${Date.now()}`;
  await page.goto('/automatizar');
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Elegir vídeos' }).click();
  await (await picker).setFiles([clip]);
  await page.getByRole('button', { name: 'Siguiente: estilo' }).click();
  await page.getByText('Solo a vertical').click();
  await page.getByRole('button', { name: 'Siguiente: publicar' }).click();
  await page.getByRole('checkbox', { name: /Publicar en YouTube/ }).check();
  await page.getByLabel('Quién puede verlo').selectOption('Todo el mundo');
  await page.getByLabel('Texto de la publicación').fill(title);
  await page.getByRole('button', { name: 'Crear y publicar' }).click();
  await expect(page.getByText('Publicado', { exact: true })).toBeVisible({ timeout: 60_000 });

  await page.getByRole('link', { name: 'Mi canal' }).click();
  await page.getByRole('button', { name: `Editar: ${title}` }).click();
  await page.getByLabel('Título').fill(`${title} mejor`);
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Cambios guardados.')).toBeVisible();
  const { videos } = await cloud.networks();
  expect(videos.map(({ snippet }) => snippet['title'])).toContain(`${title} mejor`);

  await page.getByRole('button', { name: `Comentarios: ${title} mejor` }).click();
  // Lo que escriben otros se enseña tal cual, nunca como código.
  await expect(page.getByText('Muy <b>bueno</b>')).toBeVisible();
  await page.getByRole('button', { name: 'Responder a Persona de prueba' }).click();
  await page.getByLabel('Tu respuesta a Persona de prueba').fill('¡Gracias!');
  await page.getByRole('button', { name: 'Enviar respuesta' }).click();
  await expect(page.getByText(/^Respuesta enviada/)).toBeVisible();
  expect((await cloud.networks()).replies).toContainEqual({
    parent: 'comentario1',
    text: '¡Gracias!',
  });
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 390, height: 844 });
  await expectAccessible(page);
});
