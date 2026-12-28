import { join } from 'node:path';
import { build } from 'vite';
import type { TestProject } from 'vitest/node';
import { startPostgres } from './postgres';

declare module 'vitest' {
  interface ProvidedContext {
    /** Administra un Postgres temporal, o `undefined` si no hay ninguno instalado. */
    postgresUrl: string | undefined;
  }
}

/** Compila lo mismo que se despliega y arranca una base de datos propia. */
export default async function setup(project: TestProject) {
  const root = join(import.meta.dirname, '..');
  for (const name of ['server', 'page']) {
    await build({
      root: name === 'page' ? join(root, 'src/page') : root,
      configFile: join(root, `vite.${name}.config.ts`),
      logLevel: 'error',
    });
  }
  const postgres = await startPostgres();
  if (!postgres) {
    console.warn(
      '\n⚠ SE OMITEN las pruebas de la cola: no se ha encontrado PostgreSQL (initdb y pg_ctl).\n' +
        '  Instálalo o indica su carpeta de programas en PG_BIN.\n',
    );
  }
  project.provide('postgresUrl', postgres?.url);
  return () => postgres?.stop();
}
