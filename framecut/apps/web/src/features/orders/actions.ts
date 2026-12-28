'use server';

import { redirect } from 'next/navigation';
import { serverDatabase } from '@/server/maintenance';
import { currentUser } from '@/server/session';
import { ORDER_ITEMS } from './items';

export async function requestOrder(_previous: unknown, form: FormData): Promise<'done' | 'failed'> {
  const item = form.get('item');
  const cents = typeof item === 'string' ? ORDER_ITEMS.get(item) : undefined;
  if (typeof item !== 'string' || cents === undefined) return 'failed';
  const user = (await currentUser()) ?? redirect('/entrar');
  try {
    await serverDatabase().requestOrder(user.id, item, cents);
    return 'done';
  } catch (error) {
    console.error('No se ha podido apuntar un pedido', error);
    return 'failed';
  }
}
