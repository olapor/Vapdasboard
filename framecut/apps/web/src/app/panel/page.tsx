import { setAiLimit } from '@/features/admin/actions';
import { AdminForm } from '@/features/admin/admin-form';
import { showDay } from '@/features/admin/format';
import { Card, OrderList } from '@/features/admin/parts';
import { readOrders, readOverview } from '@/server/admin';

export default async function PanelPage() {
  const [data, orders] = await Promise.all([readOverview(), readOrders()]);
  const most = Math.max(1, ...data.days.map(({ count }) => count));
  const numbers = [
    ['Usuarios', data.users],
    ['Nuevos hoy', data.days.at(-1)?.count ?? 0],
    ['Han entrado en 7 días', data.active_week],
    ['Con plan', data.paying],
  ] as const;
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {numbers.map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse justify-end rounded-box bg-panel p-4">
            <dt className="text-muted">{label}</dt>
            <dd className="font-wide text-3xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <Card title={`Pedidos sin atender: ${data.pending_orders}`}>
        <OrderList orders={orders} />
      </Card>
      <Card title="Registros, últimos 14 días">
        <ol className="flex h-36 items-end gap-1">
          {data.days.map(({ day, count }) => (
            <li key={day} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="sr-only">{showDay(day)}: </span>
              <span className="text-xs">{count}</span>
              <span
                aria-hidden
                className="min-h-0.5 w-full max-w-8 rounded-t bg-edge"
                style={{ height: `${(count / most) * 75}%` }}
              />
            </li>
          ))}
        </ol>
        <p className="flex justify-between text-muted" aria-hidden>
          <span>{showDay(data.days[0]?.day ?? '')}</span>
          <span>Hoy</span>
        </p>
      </Card>
      <Card title="Gasto de IA">
        <p>
          Este mes: {data.ai_used} de {data.ai_limit} usos entre todos.
        </p>
        <AdminForm action={setAiLimit} values={{}} label="Cambiar límite">
          <label className="flex flex-col gap-1.5 font-medium">
            Usos al mes entre todos (0 la apaga)
            <input
              name="limit"
              type="number"
              min={0}
              max={100000}
              required
              defaultValue={data.ai_limit}
              className="field h-12 max-w-48 px-3.5 text-base"
            />
          </label>
        </AdminForm>
      </Card>
    </>
  );
}
