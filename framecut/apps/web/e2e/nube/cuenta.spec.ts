import type { Page } from '@playwright/test';
import { expect, PASSWORD, signIn, signUp, test } from './helpers';

const usage = (page: Page, label: string) => page.getByRole('progressbar', { name: label });

test('nombre, plan y consumo salen de la base de datos', async ({ page, cloud }) => {
  const email = await signUp(page, cloud);
  await expect(page.getByRole('heading', { name: 'Plan: Free' })).toBeVisible();
  await expect(usage(page, 'Proyectos en la nube')).toHaveAttribute('aria-valuetext', '0 de 5');
  await expect(usage(page, 'Exportación en el servidor este mes')).toHaveAttribute(
    'aria-valuetext',
    '0 min de 10 min',
  );

  await page.getByLabel('Nombre').fill('  Ana Núñez ');
  await page.getByRole('button', { name: 'Guardar nombre' }).click();
  await expect(page.getByText('Nombre guardado.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Nombre')).toHaveValue('Ana Núñez');

  // Consumo y plan de verdad: un archivo reservado y una suscripción, por sus propias funciones.
  const [user] = await cloud.sql('select id from auth.users where email = $1', [email]);
  const id = user?.['id'];
  await cloud.sql(
    `insert into public.assets (owner_id, id, name, bytes, r2_key)
     values ($1, gen_random_uuid(), 'a.mp4', 500000000, 'originals/' || gen_random_uuid())`,
    [id],
  );
  await page.goto('/planes');
  await page.getByRole('button', { name: /^Elegir Pro/ }).click();
  await expect(page).toHaveURL('/cuenta?aviso=pago');
  await expect(page.getByRole('heading', { name: 'Plan: Pro' })).toBeVisible();
  // A partir de aquí, cambios como los que contaría Stripe sobre esa misma suscripción.
  const [paid] = await cloud.sql(
    `select stripe_customer_id as customer, stripe_subscription_id as subscription
     from public.stripe_customers join public.subscriptions using (owner_id) where owner_id = $1`,
    [id],
  );
  const subscribe = (status: string, event: string) =>
    cloud.sql(
      `select public.apply_subscription_event($1, 'customer.subscription.updated', now(), $2, $3,
        'creator', $4, now() + interval '30 days', false)`,
      [`evt_${event}_${String(id)}`, paid?.['customer'], paid?.['subscription'], status],
    );
  await subscribe('active', 'a');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Plan: Creator' })).toBeVisible();
  await expect(usage(page, 'Espacio en la nube')).toHaveAttribute(
    'aria-valuetext',
    /^500 MB de 53,7 GB$/,
  );

  // Con una suscripción viva no se puede borrar la cuenta.
  const remove = async (password: string) => {
    await page.getByLabel('Para confirmarlo, escribe tu contraseña').fill(password);
    await page.getByRole('button', { name: 'Borrar mi cuenta para siempre' }).click();
  };
  await page.getByRole('button', { name: 'Quiero borrar mi cuenta' }).click();
  await remove('no es esta');
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText(
    'La contraseña actual no es correcta.',
  );
  await remove(PASSWORD);
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('suscripción activa');
  expect(await cloud.sql('select 1 from auth.users where id = $1', [id])).toHaveLength(1);

  await subscribe('canceled', 'b');
  await remove(PASSWORD);
  await expect(page).toHaveURL('/entrar?aviso=borrada');
  await expect(page.getByRole('status')).toContainText('Tu cuenta se ha borrado');
  for (const table of ['auth.users where id', 'public.assets where owner_id']) {
    expect(await cloud.sql(`select 1 from ${table} = $1`, [id])).toHaveLength(0);
  }
  await signIn(page, email);
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'El correo o la contraseña no son correctos.',
  );
});

test('borrar la cuenta cierra también las sesiones de otros dispositivos', async ({
  page,
  cloud,
  browser,
}) => {
  const email = await signUp(page, cloud);
  const context = await browser.newContext({ locale: 'es-ES' });
  const other = await context.newPage();
  await signIn(other, email);
  await expect(other).toHaveURL('/');
  await page.getByRole('button', { name: 'Quiero borrar mi cuenta' }).click();
  await page.getByLabel('Para confirmarlo, escribe tu contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Borrar mi cuenta para siempre' }).click();
  await expect(page).toHaveURL('/entrar?aviso=borrada');
  await other.goto('/cuenta');
  await expect(other).toHaveURL('/entrar?seguir=/cuenta');
  await context.close();
});

test('nadie lee ni cambia el perfil de otro', async ({ page, cloud }) => {
  const victim = await signUp(page, cloud);
  const [row] = await cloud.sql('select id from auth.users where email = $1', [victim]);
  // Con la clave pública, que cualquiera puede conseguir, y sin sesión.
  const headers = { apikey: 'sb_publishable_pruebas', 'content-type': 'application/json' };
  const url = `${cloud.supabaseUrl()}/rest/v1/profiles?user_id=eq.${String(row?.['id'])}`;
  expect((await fetch(url, { headers })).status).toBe(401);
  const body = JSON.stringify({ display_name: 'x' });
  expect((await fetch(url, { method: 'PATCH', headers, body })).status).toBe(401);
});
