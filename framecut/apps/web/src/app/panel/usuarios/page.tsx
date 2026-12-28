import Link from 'next/link';
import { PLAN_NAMES, showDate } from '@/features/admin/format';
import { readUsers } from '@/server/admin';
import { Button, ButtonLink } from '@/ui/button';

const PAGE = 30;

export default async function UsersPage({ searchParams }: PageProps<'/panel/usuarios'>) {
  const { buscar, desde } = await searchParams;
  const search = typeof buscar === 'string' ? buscar.slice(0, 254) : '';
  const offset = typeof desde === 'string' && /^\d{1,7}$/.test(desde) ? Number(desde) : 0;
  const { total, users } = await readUsers(search, offset);
  const at = (from: number) =>
    `/panel/usuarios?${new URLSearchParams({ ...(search && { buscar: search }), desde: String(from) }).toString()}`;
  return (
    <>
      <form className="flex gap-2">
        <input
          name="buscar"
          type="search"
          defaultValue={search}
          aria-label="Buscar por correo o nombre"
          placeholder="Correo o nombre"
          className="field h-12 min-w-0 flex-1 px-3.5 text-base"
        />
        <Button type="submit" className="h-12">
          Buscar
        </Button>
      </form>
      <p className="text-muted">
        {total} {total === 1 ? 'usuario' : 'usuarios'}
      </p>
      <ul className="flex flex-col gap-2">
        {users.map((user) => (
          <li key={user.id}>
            <Link
              href={`/panel/usuarios/${user.id}`}
              className="flex flex-col gap-1 rounded-box bg-panel p-4 hover:bg-raised"
            >
              <span className="font-semibold break-all">{user.email}</span>
              <span className="text-muted">
                {[
                  user.name,
                  PLAN_NAMES[user.plan],
                  user.blocked && 'Bloqueada',
                  `Alta: ${showDate(user.created_at)}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="flex gap-3">
        {offset > 0 && (
          <ButtonLink variant="secondary" href={at(Math.max(0, offset - PAGE))}>
            Anteriores
          </ButtonLink>
        )}
        {offset + PAGE < total && (
          <ButtonLink variant="secondary" href={at(offset + PAGE)}>
            Siguientes
          </ButtonLink>
        )}
      </div>
    </>
  );
}
