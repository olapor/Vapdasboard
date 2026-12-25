import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/*
 * Los programas que usa Supabase por dentro, en su versión publicada y comprobados con su huella. Solo
 * sirven para las pruebas: no forman parte de la aplicación.
 */
const CACHE = path.join(import.meta.dirname, '../../node_modules/.cache/framecut-nube');
const RELEASES = {
  auth: {
    url: 'https://github.com/supabase/auth/releases/download/v2.200.0/auth-v2.200.0-x86.tar.gz',
    sha256: '84447339cac18d6932a2fb849e021056c9e0a8a74a65c433cde9af16851dafe1',
  },
  postgrest: {
    url: 'https://github.com/PostgREST/postgrest/releases/download/v18.0/postgrest-v18.0-linux-static-x86-64.tar.xz',
    sha256: '28729c0247706677e65ceeeea73f39601eddcd86006721593c888dc031e93776',
  },
} as const;

/** Descarga con `curl`, que respeta el proxy del sistema. Devuelve la carpeta con el programa. */
export function installRelease(name: keyof typeof RELEASES): string {
  const { url, sha256 } = RELEASES[name];
  const folder = path.join(CACHE, `${name}-${sha256.slice(0, 12)}`);
  if (existsSync(path.join(folder, name))) return folder;
  if (process.platform !== 'linux' || process.arch !== 'x64') {
    throw new Error(`No hay ${name} para este equipo`);
  }
  const archive = execFileSync('curl', ['-fsSL', '--max-time', '180', url], {
    maxBuffer: 256 * 1024 ** 2,
  });
  const actual = createHash('sha256').update(archive).digest('hex');
  if (actual !== sha256) throw new Error(`La descarga de ${name} no es la esperada: ${actual}`);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const file = path.join(folder, 'archivo');
  writeFileSync(file, archive);
  execFileSync('tar', ['xf', file, '-C', folder]);
  rmSync(file);
  return folder;
}

const POSTGRES = '/usr/lib/postgresql';

export function findPostgres(): string {
  const versions = existsSync(POSTGRES) ? readdirSync(POSTGRES) : [];
  const folder = [
    process.env['PG_BIN'],
    ...versions
      .sort((a, b) => Number(b) - Number(a))
      .map((version) => path.join(POSTGRES, version, 'bin')),
  ].find((candidate) => candidate && existsSync(path.join(candidate, 'initdb')));
  if (!folder) throw new Error('No hay Postgres en este equipo');
  return folder;
}
