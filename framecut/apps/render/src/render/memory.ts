import { readdir, readFile } from 'node:fs/promises';

const KIB = 1024;

interface ProcessEntry {
  pid: number;
  parent: number;
  bytes: number;
}

/**
 * Memoria propia de unos procesos y de todos sus descendientes. No cuenta los archivos que el sistema
 * tiene en caché, y sí la compartida, una vez por proceso: puede dar de más, nunca de menos.
 * Devuelve `undefined` si el sistema no tiene `/proc`.
 */
export async function treeMemory(roots: readonly number[]): Promise<number | undefined> {
  const names = await readdir('/proc').catch(() => undefined);
  if (!names) return undefined;
  const pids = names.filter((name) => /^\d+$/.test(name));
  const entries = (await Promise.all(pids.map(readEntry))).filter((entry) => entry !== undefined);
  const children = Map.groupBy(entries, ({ parent }) => parent);
  const pending = entries.filter(({ pid }) => roots.includes(pid));
  let total = 0;
  for (let entry = pending.pop(); entry; entry = pending.pop()) {
    total += entry.bytes;
    pending.push(...(children.get(entry.pid) ?? []));
  }
  return total;
}

async function readEntry(name: string): Promise<ProcessEntry | undefined> {
  // El proceso puede acabar entre la lista y la lectura.
  const status = await readFile(`/proc/${name}/status`, 'utf8').catch(() => undefined);
  if (status === undefined) return undefined;
  const read = (field: string) =>
    Number(new RegExp(`^${field}:\\s+(\\d+)`, 'm').exec(status)?.[1] ?? 0);
  return {
    pid: Number(name),
    parent: read('PPid'),
    bytes: (read('RssAnon') + read('RssShmem')) * KIB,
  };
}
