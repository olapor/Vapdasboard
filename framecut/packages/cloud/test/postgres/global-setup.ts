import { execFileSync } from 'node:child_process';
import { chownSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  interface ProvidedContext {
    /** Carpeta del socket, o `null` si no hay Postgres en este equipo. */
    postgresSocket: string | null;
    ffprobe: boolean;
  }
}

const ROOT = '/usr/lib/postgresql';

/** Postgres propio y temporal: solo escucha en un socket de su carpeta, sin puerto de red. */
export default async function setup(project: TestProject) {
  const required = process.env['FRAMECUT_REQUIRE_SERVICES'] === '1';
  const missing = (what: string, tests: string) => {
    if (required) throw new Error(`Falta ${what}, y FRAMECUT_REQUIRE_SERVICES=1 lo exige`);
    console.warn(`\n⚠ SIN ${what}: se OMITEN ${tests}.\n`);
  };

  const ffprobe = runs('ffprobe', '-version') && runs('ffmpeg', '-version');
  if (!ffprobe) missing('FFMPEG', 'las pruebas de análisis de archivos reales');
  project.provide('ffprobe', ffprobe);

  const binaries = findBinaries();
  const user = binaries ? unprivilegedUser() : undefined;
  if (!binaries || !user) {
    missing('POSTGRES', 'las pruebas de RLS, cuotas, revisiones y webhooks sobre la base de datos');
    project.provide('postgresSocket', null);
    return undefined;
  }

  const folder = mkdtempSync(join(tmpdir(), 'framecut-pg-'));
  if (user.uid !== undefined && user.gid !== undefined) chownSync(folder, user.uid, user.gid);
  const data = join(folder, 'data');
  const run = (program: string, args: string[]) =>
    execFileSync(join(binaries, program), args, { ...user, cwd: folder, stdio: 'pipe' });
  const stop = () => {
    if (existsSync(join(data, 'postmaster.pid'))) {
      run('pg_ctl', ['-D', data, '-m', 'immediate', '-w', 'stop']);
    }
    rmSync(folder, { recursive: true, force: true });
  };

  try {
    run('initdb', ['-D', data, '-U', 'supabase_admin', '-A', 'trust', '-E', 'UTF8', '--no-sync']);
    const options = `-c listen_addresses='' -c fsync=off -c max_connections=60 -k ${folder}`;
    run('pg_ctl', ['-D', data, '-o', options, '-l', join(folder, 'log'), '-w', 'start']);
    await createRoles(folder);
  } catch (error) {
    stop();
    throw error;
  }
  project.provide('postgresSocket', folder);
  return stop;
}

function runs(program: string, argument: string): boolean {
  try {
    execFileSync(program, [argument], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function findBinaries(): string | undefined {
  const versions = existsSync(ROOT) ? readdirSync(ROOT).sort((a, b) => Number(b) - Number(a)) : [];
  return [process.env['PG_BIN'], ...versions.map((version) => join(ROOT, version, 'bin'))].find(
    (folder) => folder !== undefined && existsSync(join(folder, 'initdb')),
  );
}

/** Postgres se niega a funcionar como root. */
function unprivilegedUser(): { uid?: number; gid?: number } | undefined {
  if (process.getuid?.() !== 0) return {};
  const id = (flag: string) =>
    Number(execFileSync('id', [flag, 'postgres'], { stdio: 'pipe' }).toString());
  try {
    return { uid: id('-u'), gid: id('-g') };
  } catch {
    return undefined;
  }
}

/** Los mismos papeles que Supabase: `postgres`, que aplica las migraciones, no es superusuario. */
async function createRoles(host: string) {
  const client = new pg.Client({ host, user: 'supabase_admin', database: 'postgres' });
  await client.connect();
  await client.query(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create role supabase_auth_admin nologin createrole;
    create role postgres login createrole createdb bypassrls;
    create role authenticator login noinherit;
    grant anon, authenticated, service_role to authenticator, postgres;
    grant supabase_auth_admin to authenticator;
  `);
  await client.end();
}
