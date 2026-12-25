import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import path from 'node:path';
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

  const app = spawn('pnpm', ['exec', 'next', 'start', '--port', String(port)], {
    cwd: path.join(import.meta.dirname, '../..'),
    stdio: 'inherit',
    env: {
      ...process.env,
      SITE_URL: siteUrl,
      SUPABASE_URL: supabase.url,
      SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE_KEY,
      SUPABASE_SECRET_KEY: SECRET_KEY,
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
