import { randomUUID } from 'node:crypto';
import { mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Carpeta temporal de este proceso. Se llama como él para que, si muere sin limpiar, el siguiente
 * sepa que puede borrarla.
 */
export async function createWorkDirectory(root: string): Promise<string> {
  await mkdir(root, { recursive: true, mode: 0o700 });
  for (const name of await readdir(root)) {
    const pid = /^(\d+)-[0-9a-f-]{36}$/.exec(name)?.[1];
    // El número propio solo puede ser de un proceso anterior: en un contenedor siempre es el mismo.
    if (pid !== undefined && (Number(pid) === process.pid || !isAlive(Number(pid)))) {
      await rm(join(root, name), { recursive: true, force: true });
    }
  }
  const directory = join(root, `${process.pid}-${randomUUID()}`);
  await mkdir(directory, { mode: 0o700 });
  return directory;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // Existe, pero es de otro usuario.
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}
