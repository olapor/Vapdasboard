import { execFile } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { chown, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { inject } from 'vitest';

const run = promisify(execFile);
const MIGRATIONS = join(import.meta.dirname, '../../../supabase/migrations');

function findPrograms(): string | undefined {
  const debian = '/usr/lib/postgresql';
  const versions = existsSync(debian)
    ? readdirSync(debian).sort((a, b) => Number(b) - Number(a))
    : [];
  return [
    process.env.PG_BIN,
    ...versions.map((version) => join(debian, version, 'bin')),
    ...(process.env.PATH ?? '').split(delimiter),
  ].find(
    (folder) => folder && ['initdb', 'pg_ctl'].every((name) => existsSync(join(folder, name))),
  );
}

/** Postgres se niega a ejecutarse como root: entonces se usa otra cuenta del sistema. */
async function unprivilegedUser(): Promise<{ uid: number; gid: number } | undefined> {
  if (process.getuid?.() !== 0) return undefined;
  const accounts = (await readFile('/etc/passwd', 'utf8'))
    .split('\n')
    .map((line) => line.split(':'));
  const account = ['postgres', 'nobody'].flatMap((name) =>
    accounts.filter(([user]) => user === name),
  );
  const [, , uid, gid] = account[0] ?? [];
  if (!uid || !gid) throw new Error('No hay ninguna cuenta con la que ejecutar Postgres');
  return { uid: Number(uid), gid: Number(gid) };
}

async function freePort(): Promise<number> {
  const server = createServer().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const address = server.address();
  await new Promise((resolve) => server.close(resolve));
  if (address === null || typeof address === 'string') throw new Error('Sin puerto');
  return address.port;
}

/** Postgres temporal, en una carpeta y un puerto propios. `undefined` si no está instalado. */
export async function startPostgres() {
  const programs = findPrograms();
  if (!programs) return undefined;
  const user = await unprivilegedUser();
  const data = await mkdtemp(join(tmpdir(), 'framecut-pg-'));
  if (user) await chown(data, user.uid, user.gid);
  const port = await freePort();
  const options = { ...user, cwd: data, env: { PATH: programs, LC_ALL: 'C' } };
  const control = (...args: string[]) =>
    run(join(programs, 'pg_ctl'), ['-D', data, '-w', ...args], options);
  const stop = async () => {
    await control('stop', '-m', 'immediate').catch(() => undefined);
    await rm(data, { recursive: true, force: true });
  };
  try {
    await run(
      join(programs, 'initdb'),
      ['-D', data, '-U', 'admin', '-A', 'trust', '-E', 'UTF8', '--no-sync'],
      options,
    );
    const settings = `-p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories= -c fsync=off`;
    await control('-l', join(data, 'log'), '-o', settings, 'start');
  } catch (error) {
    await stop();
    throw error;
  }
  return { url: `postgres://admin@127.0.0.1:${port}/postgres`, stop };
}

/**
 * Lo que Supabase ya trae y una base de datos vacía no: los papeles, las cuentas y `auth.uid()`, que
 * lee al usuario de la sesión igual que allí. Vive en las pruebas, no en la migración.
 */
const SUPABASE = `
  do $$ begin
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
  exception when duplicate_object then null; end $$;
  alter default privileges in schema public
    grant all on tables to anon, authenticated, service_role;
  create schema auth;
  grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$
    select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
  $$;
`;

export interface TestDatabase {
  url: string;
  pool: Pool;
  createUser: () => Promise<string>;
  close: () => Promise<void>;
}

/** Base de datos nueva con las migraciones reales aplicadas. */
export async function createDatabase(): Promise<TestDatabase> {
  const adminUrl = inject('postgresUrl');
  if (!adminUrl) throw new Error('Sin Postgres');
  const name = `prueba_${randomUUID().replaceAll('-', '')}`;
  const admin = new Pool({ connectionString: adminUrl, max: 1 });
  await admin.query(`create database ${name}`);
  await admin.end();
  const url = adminUrl.replace(/postgres$/, name);
  const pool = new Pool({ connectionString: url });
  // Al terminar se apaga el servidor entero, con conexiones ociosas todavía abiertas.
  pool.on('error', () => undefined);
  await pool.query(SUPABASE);
  for (const file of (await readdir(MIGRATIONS)).sort()) {
    await pool.query(await readFile(join(MIGRATIONS, file), 'utf8'));
  }
  return {
    url,
    pool,
    async createUser() {
      const id = randomUUID();
      await pool.query('insert into auth.users values ($1)', [id]);
      return id;
    },
    close: () => pool.end(),
  };
}

export const hasPostgres = () => inject('postgresUrl') !== undefined;
