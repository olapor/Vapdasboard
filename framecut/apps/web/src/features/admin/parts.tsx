import Link from 'next/link';
import type { ReactNode } from 'react';
import type { AdminOrder } from '@/server/admin';
import { handleOrder } from './actions';
import { AdminForm } from './admin-form';
import { showCents, showDate, showItem } from './format';

export function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-box bg-panel p-5">
      <h2 className="font-wide text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

type OrderRow = Omit<AdminOrder, 'user_id' | 'email'> & Partial<AdminOrder>;

export function OrderList({ orders }: { orders: readonly OrderRow[] }) {
  if (orders.length === 0) return <p className="text-muted">No hay pedidos sin atender.</p>;
  return (
    <ul className="flex flex-col divide-y divide-line">
      {orders.map((order) => (
        <li key={order.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
          <div>
            <p className="font-semibold">
              {showItem(order.item)} · {showCents(order.cents)}
            </p>
            {order.user_id && (
              <Link href={`/panel/usuarios/${order.user_id}`} className="break-all underline">
                {order.email}
              </Link>
            )}
            <p className="text-muted">{showDate(order.created_at)}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <AdminForm
              action={handleOrder}
              values={{ order: order.id, accept: 'si' }}
              label={order.item.startsWith('channel:') ? 'Marcar como hecho' : 'Activar'}
              variant="primary"
            />
            <AdminForm
              action={handleOrder}
              values={{ order: order.id, accept: 'no' }}
              label="Rechazar"
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
