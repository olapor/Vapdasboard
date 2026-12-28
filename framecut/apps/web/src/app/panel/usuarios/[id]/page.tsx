import { notFound } from 'next/navigation';
import { z } from 'zod';
import {
  createRecoveryLink,
  deleteUser,
  setBlocked,
  setName,
  setPlan,
  setProduct,
} from '@/features/admin/actions';
import { AdminForm } from '@/features/admin/admin-form';
import {
  PLAN_NAMES,
  PRODUCT_NAMES,
  showAction,
  showCents,
  showDate,
} from '@/features/admin/format';
import { Card, OrderList } from '@/features/admin/parts';
import { PRODUCTS } from '@/features/shop/catalog';
import { readUser } from '@/server/admin';

const input = 'field h-12 px-3.5 text-base';

export default async function UserPage({ params }: PageProps<'/panel/usuarios/[id]'>) {
  const id = z.uuid().safeParse((await params).id);
  const user = id.success ? await readUser(id.data) : null;
  if (!user) notFound();
  const values = { user: user.id };
  const missing = PRODUCTS.filter(
    (product) => !user.purchases.some((purchase) => purchase.product === product.id),
  );
  const facts = [
    ['Nombre', user.name ?? 'Sin nombre'],
    ['Alta', showDate(user.created_at)],
    ['Última entrada', showDate(user.last_sign_in_at)],
    ['Estado', user.blocked ? 'Bloqueada' : user.admin ? 'Administrador' : 'Activa'],
    ['Plan', PLAN_NAMES[user.plan]],
    ...(user.plan_until ? [['Plan hasta', showDate(user.plan_until)] as const] : []),
    ['IA este mes', `${user.ai_used} de ${user.ai_limit}`],
    ['Alias en la comunidad', user.alias ?? 'No participa'],
  ] as const;
  return (
    <>
      <h2 className="font-wide text-xl font-semibold break-all">{user.email}</h2>
      <div className="grid items-start gap-4 md:grid-cols-2">
        <Card title="Datos">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
            {facts.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-muted">{label}</dt>
                <dd className="break-words">{value}</dd>
              </div>
            ))}
          </dl>
          <AdminForm action={setName} values={values} label="Guardar nombre">
            <input
              name="name"
              aria-label="Nombre"
              maxLength={80}
              defaultValue={user.name ?? ''}
              className={input}
            />
          </AdminForm>
        </Card>
        {user.orders.length > 0 && (
          <Card title="Pedidos sin atender">
            <OrderList orders={user.orders} />
          </Card>
        )}
        <Card title="Plan">
          {user.paid_by_card ? (
            <p>Lo paga con tarjeta. Se cambia en Stripe.</p>
          ) : (
            <AdminForm action={setPlan} values={values} label="Cambiar plan" variant="primary">
              <label className="flex flex-col gap-1.5 font-medium">
                Plan
                <select name="plan" defaultValue={user.plan} className={input}>
                  {Object.entries(PLAN_NAMES).map(([plan, name]) => (
                    <option key={plan} value={plan}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1.5 font-medium">
                Días desde hoy
                <input
                  name="days"
                  type="number"
                  min={1}
                  max={3660}
                  required
                  defaultValue={31}
                  className={input}
                />
              </label>
            </AdminForm>
          )}
        </Card>
        <Card title="Tienda">
          {user.purchases.length === 0 && <p className="text-muted">No tiene nada comprado.</p>}
          {user.purchases.map((purchase) => (
            <div key={`${purchase.product}-${purchase.created_at}`} className="flex flex-col gap-2">
              <p>
                <strong>{PRODUCT_NAMES[purchase.product] ?? purchase.product}</strong> ·{' '}
                {purchase.manual ? 'Dado a mano' : showCents(purchase.cents)} ·{' '}
                {showDate(purchase.created_at)}
              </p>
              {purchase.manual && (
                <AdminForm
                  action={setProduct}
                  values={{ ...values, product: purchase.product, give: 'no' }}
                  label="Quitar"
                />
              )}
            </div>
          ))}
          {missing.length > 0 && (
            <AdminForm action={setProduct} values={{ ...values, give: 'si' }} label="Dar gratis">
              <select name="product" aria-label="Producto" className={input}>
                {missing.map(({ id: product }) => (
                  <option key={product} value={product}>
                    {PRODUCT_NAMES[product] ?? product}
                  </option>
                ))}
              </select>
            </AdminForm>
          )}
        </Card>
        {!user.admin && (
          <Card title="Acceso">
            <p className="text-muted">
              Si ha olvidado la contraseña, crea un enlace y mándaselo tú. Comprueba antes que te lo
              pide esa persona.
            </p>
            <AdminForm
              action={createRecoveryLink}
              values={values}
              label="Crear enlace de contraseña"
            />
            <AdminForm
              action={setBlocked}
              values={{ ...values, block: user.blocked ? 'no' : 'si' }}
              label={user.blocked ? 'Desbloquear cuenta' : 'Bloquear cuenta'}
              variant={user.blocked ? 'secondary' : 'danger'}
            />
            <details>
              <summary className="cursor-pointer py-2 text-danger">Borrar la cuenta</summary>
              <p className="py-2">
                Se borra todo lo suyo y no se puede deshacer. Escribe su correo para confirmarlo.
              </p>
              <AdminForm
                action={deleteUser}
                values={values}
                label="Borrar para siempre"
                variant="danger"
              >
                <input
                  name="confirmation"
                  aria-label="Correo de la cuenta"
                  autoComplete="off"
                  autoCapitalize="none"
                  required
                  className={input}
                />
              </AdminForm>
            </details>
          </Card>
        )}
        <Card title="Cambios que has hecho">
          {user.log.length === 0 && <p className="text-muted">Ninguno.</p>}
          <ul className="flex flex-col gap-2">
            {user.log.map((entry) => (
              <li key={`${entry.action}-${entry.created_at}`}>
                {[showAction(entry.action), entry.detail, showDate(entry.created_at)]
                  .filter(Boolean)
                  .join(' · ')}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
