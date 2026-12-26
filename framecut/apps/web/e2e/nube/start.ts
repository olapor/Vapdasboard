import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import path from 'node:path';
import { startStripeDouble } from '../../../../packages/cloud/test/stripe-double.ts';
import { startMailbox } from './mailbox.ts';
import { PUBLISHABLE_KEY, SECRET_KEY, startSupabase } from './supabase.ts';

/*
 * Arranca la aplicación compilada con la nube encendida, contra servicios de este mismo equipo. Escucha en
 * `E2E_PORT`; en el puerto siguiente, las pruebas consultan el correo y los datos de conexión.
 */
const port = Number(process.env['E2E_PORT']);
const siteUrl = `http://localhost:${port}`;
const cleanups: (() => void)[] = [];
const stop = () => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  process.exit();
};
process.on('SIGINT', stop).on('SIGTERM', stop);

try {
  await start();
} catch (error) {
  if (process.env['FRAMECUT_REQUIRE_SERVICES'] === '1') {
    cleanups.forEach((cleanup) => cleanup());
    throw error;
  }
  console.error(`\n⚠ SIN SERVICIOS DE NUBE: se OMITEN sus pruebas. ${String(error)}\n`);
  createServer((_, response) => response.end('sin servicios')).listen(port);
  serveState({ missing: true }, () => undefined);
}

async function start() {
  const mailbox = await startMailbox();
  const supabase = await startSupabase({ siteUrl, smtpPort: mailbox.port });
  cleanups.push(supabase.stop);

  const stripeKeys = { secretKey: 'sk_test_pruebas', webhookSecret: 'whsec_pruebas' };
  const stripe = await startStripeDouble({
    ...stripeKeys,
    webhookUrl: `${siteUrl}/api/stripe/webhook`,
    // Cifras de prueba, elegidas para que nadie las confunda con un precio.
    prices: {
      price_creator: { amount: 111, interval: 'month' },
      price_creator_anual: { amount: 1111, interval: 'year' },
      price_pro: { amount: 222, interval: 'month' },
      price_studio: { amount: 333, interval: 'month' },
    },
  });
  cleanups.push(stripe.close);

  const app = spawn('pnpm', ['exec', 'next', 'start', '--port', String(port)], {
    cwd: path.join(import.meta.dirname, '../..'),
    stdio: 'inherit',
    env: {
      ...process.env,
      SITE_URL: siteUrl,
      SUPABASE_URL: supabase.url,
      SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE_KEY,
      SUPABASE_SECRET_KEY: SECRET_KEY,
      STRIPE_API_URL: stripe.url,
      STRIPE_SECRET_KEY: stripeKeys.secretKey,
      STRIPE_WEBHOOK_SECRET: stripeKeys.webhookSecret,
      STRIPE_PRICES_CREATOR: 'price_creator, price_creator_anual',
      STRIPE_PRICES_PRO: 'price_pro',
      STRIPE_PRICES_STUDIO: 'price_studio',
    },
  });
  cleanups.push(() => app.kill('SIGTERM'));
  app.on('exit', stop);
  serveState({ postgresPort: supabase.postgresPort, supabaseUrl: supabase.url }, (to) => ({
    count: mailbox.count(to),
    text: mailbox.last(to)?.text,
  }));
}

function serveState(state: object, readMail: (to: string) => unknown) {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '', 'http://localhost');
    const to = url.searchParams.get('correo');
    response.end(JSON.stringify(to === null ? state : readMail(to)));
  }).listen(port + 1, '127.0.0.1');
  cleanups.push(() => server.close());
}
