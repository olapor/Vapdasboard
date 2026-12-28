import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startClaudeDouble } from '../../../../packages/cloud/test/claude-double.ts';
import { startS3Double } from '../../../../packages/cloud/test/s3-double.ts';
import { startStripeDouble } from '../../../../packages/cloud/test/stripe-double.ts';
import { startMailbox } from './mailbox.ts';
import { startSocialDouble } from './social-double.ts';
import { PUBLISHABLE_KEY, SECRET_KEY, startSupabase } from './supabase.ts';

/*
 * Con `FRAMECUT_RUNTIME=workers` usa `wrangler dev` y la compilación de Cloudflare, que es donde se publica;
 * con `FRAMECUT_ONLY_ACCOUNTS=1` pone solo las claves de Supabase.
 *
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
  serveState({ missing: true });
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

  const claudeKeys = { apiKey: 'sk-ant-pruebas', model: 'modelo-de-pruebas' };
  const claude = await startClaudeDouble(claudeKeys);
  cleanups.push(claude.close);

  const bucket = await startS3Double();
  cleanups.push(() => void bucket.close());

  const social = await startSocialDouble();
  cleanups.push(social.close);

  const accounts = {
    SITE_URL: siteUrl,
    SUPABASE_URL: supabase.url,
    SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE_KEY,
    SUPABASE_SECRET_KEY: SECRET_KEY,
  };
  const app = launch({
    ...accounts,
    ...(process.env['FRAMECUT_ONLY_ACCOUNTS'] !== '1' && {
      R2_ENDPOINT: bucket.config.endpoint,
      R2_ACCOUNT_ID: '0'.repeat(32),
      R2_BUCKET: bucket.config.bucket,
      R2_ACCESS_KEY_ID: bucket.config.accessKeyId,
      R2_SECRET_ACCESS_KEY: bucket.config.secretAccessKey,
      STRIPE_API_URL: stripe.url,
      STRIPE_SECRET_KEY: stripeKeys.secretKey,
      STRIPE_WEBHOOK_SECRET: stripeKeys.webhookSecret,
      STRIPE_PRICES_CREATOR: 'price_creator, price_creator_anual',
      STRIPE_PRICES_PRO: 'price_pro',
      STRIPE_PRICES_STUDIO: 'price_studio',
      SOCIAL_SECRET: Buffer.alloc(32, 1).toString('base64'),
      SOCIAL_TEST_URL: social.url,
      YOUTUBE_CLIENT_ID: 'youtube-pruebas',
      YOUTUBE_CLIENT_SECRET: 'youtube-secreto',
      TIKTOK_CLIENT_KEY: 'tiktok-pruebas',
      TIKTOK_CLIENT_SECRET: 'tiktok-secreto',
      ANTHROPIC_API_URL: claude.url,
      ANTHROPIC_API_KEY: claudeKeys.apiKey,
      ANTHROPIC_MODEL: claudeKeys.model,
    }),
  });
  cleanups.push(() => app.kill('SIGTERM'));
  app.on('exit', stop);
  serveState(
    {
      onlyAccounts: process.env['FRAMECUT_ONLY_ACCOUNTS'] === '1',
      postgresPort: supabase.postgresPort,
      supabaseUrl: supabase.url,
    },
    { mailbox, bucket, social, claude },
  );
}

function launch(variables: Record<string, string>) {
  const cwd = path.join(import.meta.dirname, '../..');
  if (process.env['FRAMECUT_RUNTIME'] !== 'workers') {
    return spawn('pnpm', ['exec', 'next', 'start', '--port', String(port)], {
      cwd,
      stdio: 'inherit',
      env: { ...process.env, ...variables },
    });
  }
  const folder = mkdtempSync(path.join(tmpdir(), 'framecut-workers-'));
  cleanups.push(() => rmSync(folder, { recursive: true, force: true }));
  const envFile = path.join(folder, 'variables');
  writeFileSync(
    envFile,
    Object.entries(variables)
      .map(([name, value]) => `${name}="${value}"\n`)
      .join(''),
  );
  const options = ['--port', String(port), '--env-file', envFile, '--persist-to', folder];
  // Directamente y no con pnpm: así recibe la señal de parada y no deja nada en marcha.
  return spawn('node_modules/.bin/wrangler', ['dev', ...options], { cwd, stdio: 'inherit' });
}

interface Doubles {
  mailbox: Awaited<ReturnType<typeof startMailbox>>;
  bucket: Awaited<ReturnType<typeof startS3Double>>;
  social: Awaited<ReturnType<typeof startSocialDouble>>;
  claude: Awaited<ReturnType<typeof startClaudeDouble>>;
}

function serveState(state: object, doubles?: Doubles) {
  const server = createServer((request, response) => {
    const { pathname, searchParams } = new URL(request.url ?? '', 'http://localhost');
    const to = searchParams.get('correo');
    const answers: Record<string, () => unknown> = {
      '/': () => state,
      '/correo': () => ({
        count: doubles?.mailbox.count(to ?? ''),
        text: doubles?.mailbox.last(to ?? '')?.text,
      }),
      '/redes': () => doubles?.social.state(),
      '/claude': () => doubles?.claude.calls,
      '/bucket': () => [...(doubles?.bucket.objects.keys() ?? [])],
    };
    response.end(JSON.stringify(answers[pathname]?.()));
  }).listen(port + 1, '127.0.0.1');
  cleanups.push(() => server.close());
}
