import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { socket, TestDatabase } from './postgres/database';

describe.skipIf(!socket)('panel del propietario', () => {
  let db: TestDatabase;
  let admin: string;
  let ana: string;
  beforeAll(async () => {
    db = await TestDatabase.create();
    admin = await db.signUp();
    ana = await db.signUp();
    await db.owner.query('insert into private.admins (user_id) values ($1)', [admin]);
  });
  afterAll(() => db.close());

  const id = randomUUID();
  const calls: [string, unknown[]][] = [
    ['admin_note($1, $2, $3)', [id, 'x']],
    ['admin_overview($1)', []],
    ['admin_users($1, $2, $3)', ['', 0]],
    ['admin_user($1, $2)', [id]],
    ['admin_orders($1)', []],
    ['admin_handle_order($1, $2, $3)', [id, true]],
    ['admin_set_plan($1, $2, $3, $4)', [id, 'pro', 31]],
    ['admin_set_product($1, $2, $3, $4)', [id, 'youtube', true]],
    ['admin_set_name($1, $2, $3)', [id, 'x']],
    ['admin_set_ai_limit($1, $2)', [1]],
    ['admin_check_target($1, $2)', [id]],
    ['admin_prepare_deletion($1, $2)', [id]],
    ['admin_reports($1)', []],
    ['admin_review($1, $2, $3, $4)', ['poll', id, false]],
  ];

  it('ninguna función atiende a quien no administra', async () => {
    const { rows } = await db.owner.query<{ name: string }>(
      "select proname as name from pg_proc where proname like 'admin\\_%' and prokind = 'f'",
    );
    expect(rows.map(({ name }) => name).sort()).toEqual(
      calls.map(([call]) => call.split('(')[0]).sort(),
    );
    for (const [call, args] of calls)
      await expect(
        db.owner.query(`select public.${call}`, [ana, ...args]),
        call,
      ).rejects.toMatchObject({ message: 'not_found' });
  });

  it('nadie puede llamarlas desde el navegador', async () => {
    const { rows } = await db.owner.query(
      `select p.proname from pg_proc p, unnest(array['anon', 'authenticated']) role
       where (p.proname like 'admin\\_%' or p.proname = 'is_admin')
         and has_function_privilege(role, p.oid, 'execute')`,
    );
    expect(rows).toEqual([]);
  });

  it('no toca un plan que se paga con tarjeta', async () => {
    await db.owner.query("update auth.users set email = 'ana@pruebas.example' where id = $1", [
      ana,
    ]);
    await db.subscribe(ana, 'pro');
    for (const call of ["admin_set_plan($1, $2, 'free', 31)", 'admin_prepare_deletion($1, $2)'])
      await expect(db.owner.query(`select public.${call}`, [admin, ana])).rejects.toMatchObject({
        message: 'paid_by_card',
      });
  });

  it('otro administrador no se puede bloquear ni borrar', async () => {
    await expect(
      db.owner.query('select public.admin_prepare_deletion($1, $1)', [admin]),
    ).rejects.toMatchObject({ message: 'target_is_admin' });
  });
});
