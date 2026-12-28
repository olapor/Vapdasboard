import 'server-only';
import { currentUser, sessionClient } from './session';

/** Lo que ha pedido quien ha entrado y sigue sin activar. Lo filtra RLS. */
export async function readPendingOrders(): Promise<ReadonlySet<string>> {
  if (!(await currentUser())) return new Set();
  const { data, error } = await (
    await sessionClient()
  )
    .from('orders')
    .select('item')
    .is('handled_at', null)
    .overrideTypes<{ item: string }[], { merge: false }>();
  if (error) throw new Error(`No se pudieron leer los pedidos (${error.code})`);
  return new Set(data.map(({ item }) => item));
}
