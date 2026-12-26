import 'server-only';
import { currentUser, sessionClient } from '@/server/session';

const WINDOW_SECONDS = 15 * 60;

/** Si esta sesión se abrió hace poco con el enlace de recuperar la contraseña. */
export async function isRecentRecovery(): Promise<boolean> {
  if (!(await currentUser())) return false;
  const { data } = await (await sessionClient()).auth.getClaims();
  const methods = data?.claims.amr ?? [];
  const oldest = Date.now() / 1000 - WINDOW_SECONDS;
  return methods.some(
    (entry) => typeof entry === 'object' && entry.method === 'recovery' && entry.timestamp > oldest,
  );
}
