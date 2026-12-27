import 'server-only';
import { cloudConfig } from './cloud';
import { currentUser } from './session';

/**
 * Crear, el canal y la comunidad piden una cuenta. Si el servicio de cuentas no contesta se deja pasar: nada de lo
 * que hay ahí es de nadie más, y cada operación vuelve a comprobar la sesión.
 */
export async function needsSignIn(): Promise<boolean> {
  if (!cloudConfig().accounts) return false;
  try {
    return (await currentUser()) === null;
  } catch (error) {
    console.error('No se ha podido comprobar la sesión', error);
    return false;
  }
}
