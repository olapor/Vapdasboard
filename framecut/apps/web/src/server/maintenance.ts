import 'server-only';
import { after } from 'next/server';
import {
  createCloudDatabase,
  createObjectStorage,
  createSupabaseCaller,
  runMaintenance,
} from '@framecut/cloud';
import { cache } from 'react';
import { cloudConfig, requireAccounts } from './cloud';

/** Operaciones con la clave de servidor. Se saltan los permisos: el dueño sale siempre de la sesión. */
export const serverDatabase = cache(() =>
  createCloudDatabase(createSupabaseCaller(requireAccounts().database)),
);

export function serverStorage() {
  const { storage } = cloudConfig();
  return storage && createObjectStorage({ config: storage, fetch, now: () => new Date() });
}

/**
 * Borra de R2 lo que ya no es de nadie, después de responder. Hacerlo al hilo de cada borrado evita pagar
 * un proceso aparte; lo que falle se queda en la cola y lo recoge la siguiente vez.
 */
export function afterCleanup(): void {
  const storage = serverStorage();
  if (!storage) return;
  after(async () => {
    const { failures } = await runMaintenance({
      ...{ database: serverDatabase(), storage },
      // Cada uno son hasta tres peticiones, y Cloudflare gratis solo deja hacer 50 por visita.
      batch: 10,
    });
    for (const failure of failures) console.error('Limpieza de R2', failure);
  });
}
