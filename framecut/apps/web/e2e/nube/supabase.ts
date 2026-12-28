import { execFileSync, spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { chownSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import { createServer as createSocket } from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { findPostgres, installRelease } from './binaries.ts';

const MIGRATIONS = path.join(import.meta.dirname, '../../../../supabase/migrations');

export const PUBLISHABLE_KEY = 'sb_publishable_pruebas';
export const SECRET_KEY = 'sb_secret_pruebas';

export async function freePort(): Promise<number> {
  const server = createSocket();
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  await new Promise((done) => server.close(done));
  return port;
}

/**
 * Supabase sin su panel: Postgres, el servicio de cuentas (GoTrue) y la API de datos (PostgREST)
 * auténticos, con las migraciones de FRAMECUT. Lo único propio es la puerta de entrada, que en Supabase
 * convierte las claves `sb_…` en el papel de cada una.
 */
export async function startSupabase({ siteUrl, smtpPort }: { siteUrl: string; smtpPort: number }) {
  const authFolder = installRelease('auth');
  const postgrest = path.join(installRelease('postgrest'), 'postgrest');
  const children: ChildProcess[] = [];
  const postgres = startPostgres(await freePort());
  const jwtSecret = randomUUID() + randomUUID();
  const [authPort, restPort, port] = [await freePort(), await freePort(), await freePort()];
  const url = `http://127.0.0.1:${port}`;

  const start = (program: string, args: string[], cwd: string, env: Record<string, string>) => {
    const child = spawn(program, args, {
      cwd,
      env: { PATH: process.env['PATH'] ?? '', ...env } as unknown as NodeJS.ProcessEnv,
      stdio: ['ignore', 'ignore', process.env['NUBE_LOG'] ? 'inherit' : 'ignore'],
    });
    children.push(child);
  };

  const authEnv = {
    GOTRUE_DB_DRIVER: 'postgres',
    DATABASE_URL: `postgres://supabase_auth_admin@127.0.0.1:${postgres.port}/postgres`,
    DB_NAMESPACE: 'auth',
    GOTRUE_API_HOST: '127.0.0.1',
    PORT: String(authPort),
    API_EXTERNAL_URL: `${url}/auth/v1`,
    GOTRUE_SITE_URL: siteUrl,
    GOTRUE_JWT_SECRET: jwtSecret,
    GOTRUE_PASSKEY_ENABLED: 'true',
    GOTRUE_WEBAUTHN_RP_ID: new URL(siteUrl).hostname,
    GOTRUE_WEBAUTHN_RP_DISPLAY_NAME: 'FRAMECUT',
    GOTRUE_WEBAUTHN_RP_ORIGINS: siteUrl,
    GOTRUE_JWT_AUD: 'authenticated',
    GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated',
    GOTRUE_JWT_ADMIN_ROLES: 'service_role',
    GOTRUE_JWT_EXP: '3600',
    GOTRUE_EXTERNAL_EMAIL_ENABLED: 'true',
    GOTRUE_EXTERNAL_GOOGLE_ENABLED: 'true',
    GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID: 'cliente',
    GOTRUE_EXTERNAL_GOOGLE_SECRET: 'secreto',
    GOTRUE_EXTERNAL_GOOGLE_REDIRECT_URI: `${url}/auth/v1/callback`,
    GOTRUE_MAILER_AUTOCONFIRM: 'false',
    // Las rutas del correo son relativas a la puerta de entrada, como en Supabase.
    GOTRUE_MAILER_URLPATHS_CONFIRMATION: '/auth/v1/verify',
    GOTRUE_MAILER_URLPATHS_RECOVERY: '/auth/v1/verify',
    GOTRUE_SMTP_HOST: '127.0.0.1',
    GOTRUE_SMTP_PORT: String(smtpPort),
    GOTRUE_SMTP_ADMIN_EMAIL: 'framecut@pruebas.example',
    GOTRUE_SMTP_MAX_FREQUENCY: '1s',
    // Todas las peticiones salen del mismo servidor.
    GOTRUE_RATE_LIMIT_EMAIL_SENT: '100000',
    GOTRUE_RATE_LIMIT_VERIFY: '100000',
    GOTRUE_RATE_LIMIT_OTP: '100000',
    GOTRUE_RATE_LIMIT_TOKEN_REFRESH: '100000',
    GOTRUE_LOG_LEVEL: 'warn',
  };
  try {
    await prepareRoles(postgres.port);
    execFileSync(path.join(authFolder, 'auth'), ['migrate'], {
      cwd: authFolder,
      env: { PATH: process.env['PATH'], ...authEnv } as unknown as NodeJS.ProcessEnv,
      stdio: 'pipe',
    });
    await applyMigrations(postgres.port);
  } catch (error) {
    postgres.stop();
    throw error;
  }
  start(path.join(authFolder, 'auth'), ['serve'], authFolder, authEnv);
  start(postgrest, [], tmpdir(), {
    PGRST_DB_URI: `postgres://authenticator@127.0.0.1:${postgres.port}/postgres`,
    PGRST_DB_SCHEMAS: 'public',
    PGRST_DB_ANON_ROLE: 'anon',
    PGRST_JWT_SECRET: jwtSecret,
    PGRST_SERVER_HOST: '127.0.0.1',
    PGRST_SERVER_PORT: String(restPort),
  });

  const keys: Record<string, string> = {
    [PUBLISHABLE_KEY]: signToken('anon', jwtSecret),
    [SECRET_KEY]: signToken('service_role', jwtSecret),
  };
  const gateway = createServer((request, response) => {
    const [, service] = /^\/(auth|rest)\/v1/.exec(request.url ?? '') ?? [];
    const key = String(request.headers['apikey'] ?? '');
    const target = { auth: authPort, rest: restPort }[service ?? ''];
    const isLink = /^\/auth\/v1\/(verify|authorize|callback)\?/.test(request.url ?? '');
    if (!target || (!keys[key] && !isLink)) {
      response.writeHead(target ? 401 : 404).end('{"message":"Invalid API key"}');
      return;
    }
    const headers = { ...request.headers };
    const token = headers.authorization?.replace('Bearer ', '');
    if (keys[key] && (!token || token === key)) headers.authorization = `Bearer ${keys[key]}`;
    const upstream = httpRequest(
      {
        host: '127.0.0.1',
        port: target,
        method: request.method,
        path: (request.url ?? '').replace(`/${service}/v1`, ''),
        headers,
      },
      (reply) => {
        response.writeHead(reply.statusCode ?? 502, reply.headers);
        reply.pipe(response);
      },
    );
    upstream.on('error', () => response.writeHead(502).end());
    request.pipe(upstream);
  });
  await new Promise<void>((done) => gateway.listen(port, '127.0.0.1', done));
  await until(`${url}/auth/v1/health`);
  await until(`${url}/rest/v1/`);

  return {
    url,
    postgresPort: postgres.port,
    stop() {
      gateway.close();
      for (const child of children) child.kill('SIGKILL');
      postgres.stop();
    },
  };
}

async function until(url: string) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const response = await fetch(url, { headers: { apikey: SECRET_KEY } }).catch(() => undefined);
    if (response?.ok) return;
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error(`No arranca: ${url}`);
}

function signToken(role: string, secret: string): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
    role,
    exp: Math.floor(Date.now() / 1000) + 86_400,
  })}`;
  return `${unsigned}.${createHmac('sha256', secret).update(unsigned).digest('base64url')}`;
}

/** Temporal y solo accesible desde este equipo. */
function startPostgres(port: number) {
  const binaries = findPostgres();
  const id = (flag: string) => Number(execFileSync('id', [flag, 'postgres']).toString());
  // Postgres se niega a funcionar como root.
  const user = process.getuid?.() === 0 ? { uid: id('-u'), gid: id('-g') } : undefined;
  const folder = mkdtempSync(path.join(tmpdir(), 'framecut-nube-'));
  if (user) chownSync(folder, user.uid, user.gid);
  const data = path.join(folder, 'data');
  const run = (program: string, args: string[]) =>
    execFileSync(path.join(binaries, program), args, { ...user, cwd: folder, stdio: 'pipe' });
  run('initdb', ['-D', data, '-U', 'supabase_admin', '-A', 'trust', '-E', 'UTF8', '--no-sync']);
  const options = `-c listen_addresses=127.0.0.1 -c port=${port} -c fsync=off -c max_connections=100 -k ${folder}`;
  run('pg_ctl', ['-D', data, '-o', options, '-l', path.join(folder, 'log'), '-w', 'start']);
  return {
    port,
    stop() {
      run('pg_ctl', ['-D', data, '-m', 'immediate', '-w', 'stop']);
      rmSync(folder, { recursive: true, force: true });
    },
  };
}

async function query(port: number, user: string, statements: string[]) {
  const client = new pg.Client({ host: '127.0.0.1', port, user, database: 'postgres' });
  await client.connect();
  try {
    for (const sql of statements) await client.query(sql);
  } finally {
    await client.end();
  }
}

/** Los mismos papeles y permisos de partida que un proyecto nuevo de Supabase. */
const prepareRoles = (port: number) =>
  query(port, 'supabase_admin', [
    `create role anon nologin;
     create role authenticated nologin;
     create role service_role nologin bypassrls;
     create role supabase_auth_admin login createrole noinherit;
     create role postgres login createrole createdb bypassrls;
     create role authenticator login noinherit;
     grant anon, authenticated, service_role to authenticator, postgres;
     create schema auth authorization supabase_auth_admin;
     grant usage on schema auth to anon, authenticated, service_role, postgres;
     alter role supabase_auth_admin set search_path = 'auth';
     grant create on database postgres to supabase_auth_admin;
     alter database postgres owner to postgres;
     alter schema public owner to postgres;
     grant usage on schema public to anon, authenticated, service_role;
     alter default privileges for role postgres in schema public
       grant all on tables to anon, authenticated, service_role;
     alter default privileges for role postgres in schema public
       grant all on sequences to anon, authenticated, service_role;
     alter default privileges for role postgres in schema public
       grant all on functions to anon, authenticated, service_role;`,
  ]);

async function applyMigrations(port: number) {
  await query(port, 'supabase_admin', ['grant all on all tables in schema auth to postgres']);
  const files = readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql'));
  await query(
    port,
    'postgres',
    files.sort().map((name) => readFileSync(path.join(MIGRATIONS, name), 'utf8')),
  );
}
