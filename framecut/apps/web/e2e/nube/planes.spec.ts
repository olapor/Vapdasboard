import { createHmac } from 'node:crypto';
import { expect, signUp, test } from './helpers';

test('los planes enseñan los límites de la base de datos y los precios de Stripe', async ({
  page,
  cloud,
}) => {
  await page.goto('/planes');
  const cards = page.getByRole('main').getByRole('listitem');
  await expect(cards).toHaveCount(4);
  await expect(page.getByText('Estos límites son provisionales')).toBeVisible();
  const [row] = await cloud.sql("select max_projects from public.plans where id = 'studio'");
  const studio = cards.filter({ has: page.getByRole('heading', { name: 'Studio' }) });
  await expect(studio).toContainText(
    `Proyectos en la nube${new Intl.NumberFormat('es').format(Number(row?.['max_projects']))}`,
  );
  await expect(studio).toContainText(/3,33\s€ al mes/);
  const creator = cards.filter({ has: page.getByRole('heading', { name: 'Creator' }) });
  await expect(creator).toContainText(/11,11\s€ al año/);
  // Sin sesión se ofrece entrar, no pagar.
  await expect(page.getByRole('button', { name: /^Elegir/ })).toHaveCount(0);
  await creator.getByRole('link', { name: 'Entrar para elegirlo' }).click();
  await expect(page).toHaveURL(/\/entrar\?seguir=(\/|%2F)planes/);
});

test('el pago cambia el plan por el aviso firmado, y no deja pagar dos veces', async ({
  page,
  cloud,
}) => {
  await signUp(page, cloud);
  // La página de «pago correcto» no concede nada por sí misma.
  await page.goto('/cuenta?aviso=pago');
  await expect(page.getByRole('heading', { name: 'Plan: Free' })).toBeVisible();

  await page.goto('/planes');
  await page.getByRole('button', { name: /^Elegir Creator: 1,11/ }).click();
  await expect(page).toHaveURL('/cuenta?aviso=pago');
  await expect(page.getByRole('heading', { name: 'Plan: Creator' })).toBeVisible();
  await expect(page.getByText(/Se renueva el/)).toBeVisible();

  await page.goto('/planes');
  await expect(page.getByText('Ya tienes una suscripción')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Elegir/ })).toHaveCount(0);
  await page.goto('/cuenta');
  await page.getByRole('button', { name: 'Gestionar la suscripción' }).click();
  await expect(page.getByText('Portal de pruebas')).toBeVisible();
});

test('un aviso sin firma, mal firmado o antiguo no hace nada', async ({ request, cloud }) => {
  const body = JSON.stringify({ id: 'evt_falso', type: 'customer.subscription.created' });
  const send = (signature?: string) =>
    request.post('/api/stripe/webhook', {
      data: body,
      headers: signature ? { 'stripe-signature': signature } : {},
    });
  const sign = (secret: string, at: number) =>
    `t=${at},v1=${createHmac('sha256', secret).update(`${at}.${body}`).digest('hex')}`;
  const now = Math.floor(Date.now() / 1000);
  expect((await send()).status()).toBe(400);
  expect((await send(sign('whsec_otro', now))).status()).toBe(400);
  expect((await send(sign('whsec_pruebas', now - 3600))).status()).toBe(400);
  const huge = await request.post('/api/stripe/webhook', { data: 'x'.repeat(600 * 1024) });
  expect(huge.status()).toBe(413);
  expect(
    await cloud.sql("select 1 from public.stripe_events where event_id = 'evt_falso'"),
  ).toEqual([]);
});
