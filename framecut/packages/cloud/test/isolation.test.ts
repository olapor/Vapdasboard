import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createObjectKey } from '../src';
import { newDocument, socket, TestDatabase } from './postgres/database';

/** Tablas de otras migraciones, con sus propias pruebas de aislamiento. */
const COVERED_ELSEWHERE = ['render_jobs', 'social_connections'];
/** Sin acceso para ningún usuario. Las de la comunidad se prueban en community.test.ts. */
const isCoveredElsewhere = (name: string) =>
  COVERED_ELSEWHERE.includes(name) || name.startsWith('community_');

/** Columna que identifica al dueño, o `null` si la tabla es solo del servidor. */
const TABLES: Record<string, string | null> = {
  profiles: 'user_id',
  projects: 'owner_id',
  project_documents: 'owner_id',
  project_versions: 'owner_id',
  project_assets: 'owner_id',
  assets: 'owner_id',
  asset_variants: 'owner_id',
  subscriptions: 'owner_id',
  usage_ledger: 'owner_id',
  purchases: 'owner_id',
  orders: 'owner_id',
  shop_files: null,
  stripe_customers: null,
  stripe_events: null,
  storage_deletions: null,
  plans: null,
  ai_limits: null,
  ai_requests: null,
};
const OWNED = Object.entries(TABLES).flatMap(([table, column]) =>
  column ? [[table, column] as const] : [],
);
const SERVER_ONLY = [
  'stripe_customers',
  'stripe_events',
  'storage_deletions',
  'shop_files',
  'ai_limits',
  'ai_requests',
];

describe.skipIf(!socket)('aislamiento entre usuarios', () => {
  let db: TestDatabase;
  let ana: string;
  let berto: string;
  let project: string;
  let asset: string;

  /** Deja al usuario con al menos una fila en cada tabla. */
  async function populate(owner: string) {
    const assetId = randomUUID();
    const document = await db.newProject(owner);
    await db.server.reserveUpload({
      ownerId: owner,
      projectId: document.id,
      assetId,
      name: 'a.mp4',
      bytes: 1000,
      key: createObjectKey('originals'),
    });
    await db.server.startUpload(owner, assetId, 'subida');
    await db.server.finishUpload(owner, assetId);
    const task = await db.server.claimValidation(60);
    if (!task) throw new Error('Tenía que haber un archivo por analizar');
    await db.server.acceptAsset(task, {
      contentType: 'image/png',
      media: { kind: 'image', bytes: 1000, width: 1, height: 1 },
    });
    const variant = { ownerId: owner, assetId, kind: 'proxy' as const, bytes: 5 };
    await db.server.saveVariant({ ...variant, key: createObjectKey('variants') });
    await db.server.saveVariant({ ...variant, key: createObjectKey('variants') });
    await db.user(owner).save(document, 1);
    await db.subscribe(owner, 'creator');
    const customerId = await db.server.linkStripeCustomer(owner, 'cus_ya_tiene');
    const purchase = { customerId, productId: 'youtube', amountCents: 699, currency: 'eur' };
    const paid = { ...purchase, sessionId: `cs_${assetId}`, paymentIntentId: `pi_${assetId}` };
    expect(await db.server.recordPurchase(paid)).toBe(true);
    expect(await db.server.recordPurchase(paid)).toBe(false);
    await db.owner.query(
      `insert into public.shop_files (product_id, position, kind, title, body)
       values ('youtube', 1, 'lesson', 'Uno', 'Texto') on conflict do nothing`,
    );
    await db.server.reserveAi(owner, 'fix');
    expect(await db.server.requestOrder(owner, 'plan:pro', 999)).toBe(true);
    expect(await db.server.requestOrder(owner, 'plan:pro', 999)).toBe(false);
    return { project: document.id, asset: assetId };
  }

  beforeAll(async () => {
    db = await TestDatabase.create();
    ana = await db.signUp();
    berto = await db.signUp();
    ({ project, asset } = await populate(berto));
    await populate(ana);
  });
  afterAll(() => db.close());

  const asAna = (sql: string, values?: unknown[]) => db.user(ana).query(sql, values);

  it('las pruebas cubren todas las tablas, y cada una tiene datos de Berto', async () => {
    const { rows } = await db.owner.query<{ name: string }>(
      `select relname as name from pg_class
       where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'v', 'm', 'f')`,
    );
    const names = rows.map(({ name }) => name).filter((name) => !isCoveredElsewhere(name));
    expect(names.sort()).toEqual(Object.keys(TABLES).sort());
    for (const [table, column] of OWNED) {
      expect(await db.count(table, `${column} = $1`, [berto]), table).toBeGreaterThan(0);
    }
    for (const table of SERVER_ONLY) expect(await db.count(table), table).toBeGreaterThan(0);
  });

  it('ninguna tabla queda sin RLS', async () => {
    const unprotected = `
      select relname from pg_class
      where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and not relrowsecurity`;
    expect((await db.owner.query(unprotected)).rows).toEqual([]);
    await db.owner.query('create table public.olvidada (id int)');
    expect((await db.owner.query(unprotected)).rows).toEqual([{ relname: 'olvidada' }]);
    // Aun olvidando RLS, los permisos por defecto la dejan cerrada.
    await expect(asAna('select * from olvidada')).rejects.toThrow('permission denied');
    await db.owner.query('drop table public.olvidada');
  });

  it.each(OWNED)('%s: Ana lee lo suyo y nada de Berto', async (table, column) => {
    const mine = await asAna(`select ${column} as owner from ${table}`);
    expect(mine.length).toBeGreaterThan(0);
    expect(new Set(mine.map(({ owner }) => owner))).toEqual(new Set([ana]));
    expect(await asAna(`select ${column} from ${table} where ${column} = $1`, [berto])).toEqual([]);
  });

  it.each(Object.entries(TABLES))('%s: nadie escribe directamente', async (table, column) => {
    const key = column ?? (await firstColumn(table));
    const change = `update ${table} set ${key} = ${key}`;
    for (const sql of [`insert into ${table} default values`, change, `delete from ${table}`]) {
      await expect(asAna(sql), sql).rejects.toThrow('permission denied');
      await expect(db.as('anon', null, sql), sql).rejects.toThrow('permission denied');
      await expect(db.as('service_role', null, sql), sql).rejects.toThrow('permission denied');
    }
    for (const role of ['authenticated', 'anon', 'service_role'] as const) {
      await expect(db.as(role, ana, `truncate ${table} cascade`)).rejects.toThrow('denied');
    }
  });

  it.each(Object.keys(TABLES))('%s: un anónimo no ve nada', async (table) => {
    await expect(db.as('anon', null, `select 1 from ${table}`)).rejects.toThrow('denied');
  });

  it('una sesión sin usuario no ve ninguna fila', async () => {
    for (const [table, column] of OWNED) {
      expect(await db.as('authenticated', null, `select ${column} from ${table}`)).toEqual([]);
    }
  });

  it.each(SERVER_ONLY)('%s: tampoco la lee un usuario', async (table) => {
    await expect(asAna(`select 1 from ${table}`)).rejects.toThrow('permission denied');
  });

  it('las cuentas de redes conectadas solo las toca el servidor', async () => {
    for (const sql of [
      'select 1 from social_connections',
      'insert into social_connections default values',
      'update social_connections set name = name',
      'delete from social_connections',
    ]) {
      await expect(asAna(sql), sql).rejects.toThrow('permission denied');
      await expect(db.as('anon', null, sql), sql).rejects.toThrow('permission denied');
    }
  });

  it('las claves de almacenamiento no se enseñan ni a su dueño', async () => {
    for (const column of ['r2_key', 'upload_id']) {
      await expect(asAna(`select ${column} from assets`)).rejects.toThrow('permission denied');
    }
    await expect(asAna('select r2_key from asset_variants')).rejects.toThrow('permission denied');
  });

  it('el perfil: cada uno cambia su nombre, y solo su nombre', async () => {
    await asAna(`update profiles set display_name = 'Ana'`);
    await asAna(`update profiles set display_name = 'Intrusa' where user_id = $1`, [berto]);
    const { rows } = await db.owner.query('select user_id, display_name from public.profiles');
    expect(rows).toContainEqual({ user_id: ana, display_name: 'Ana' });
    expect(rows).toContainEqual({ user_id: berto, display_name: null });
    await expect(asAna('update profiles set created_at = now()')).rejects.toThrow('denied');
    await expect(asAna('update profiles set user_id = $1', [berto])).rejects.toThrow('denied');
  });

  it('las funciones de usuario no alcanzan lo de otro', async () => {
    const theirs = { ...newDocument(), id: project };
    await expect(db.user(ana).save(theirs, 2)).rejects.toThrow('revision_conflict');
    await db.user(ana).removeProject(project);
    await db.user(ana).removeAsset(asset);
    expect(await db.count('projects', 'id = $1', [project])).toBe(1);
    expect(await db.count('assets', 'id = $1', [asset])).toBe(1);

    // Mismo identificador, cuentas distintas: ni choca ni permite averiguar que existe.
    await db.user(ana).create({ ...theirs, name: 'El de Ana' });
    const { rows } = await db.owner.query(
      'select owner_id, name from public.projects where id = $1 order by name',
      [project],
    );
    expect(rows).toEqual([
      { owner_id: ana, name: 'El de Ana' },
      { owner_id: berto, name: 'Prueba' },
    ]);
    await db.user(ana).removeProject(project);
    expect(await db.count('projects', 'id = $1', [project])).toBe(1);
  });

  it('un documento de Ana que mencione un archivo de Berto no se lo da', async () => {
    const document = await db.newProject(ana, [asset]);
    expect(await db.count('project_assets', 'project_id = $1', [document.id])).toBe(0);
    expect(await db.server.readAsset(ana, asset)).toBeUndefined();
  });

  it('el servidor no puede reservar una subida en el proyecto de otro', async () => {
    const request = { projectId: project, assetId: randomUUID(), name: 'x', bytes: 1 };
    await expect(
      db.server.reserveUpload({ ownerId: ana, ...request, key: createObjectKey('originals') }),
    ).rejects.toThrow('project_not_found');
  });

  it('ni el dueño de las tablas puede mezclar recursos de dos cuentas', async () => {
    const own = await db.newProject(ana);
    await expect(
      db.owner.query('insert into public.project_assets values ($1, $2, $3)', [ana, own.id, asset]),
    ).rejects.toThrow('foreign key');
    await expect(
      db.owner.query(`insert into public.asset_variants values ($1, $2, 'thumbnail', $3, 1)`, [
        ana,
        asset,
        createObjectKey('variants'),
      ]),
    ).rejects.toThrow('foreign key');
  });

  it('solo las funciones previstas son públicas, y todas fijan search_path', async () => {
    const { rows } = await db.owner.query<Record<string, unknown>>(`
      select proname as name, prosecdef as definer,
        coalesce(proconfig @> array['search_path=""'], false) as pinned,
        has_function_privilege('anon', oid, 'execute') as anon,
        has_function_privilege('authenticated', oid, 'execute') as signed_in
      from pg_proc where pronamespace in ('public'::regnamespace, 'private'::regnamespace)`);
    const names = (filter: string) =>
      rows
        .filter((row) => row[filter] === true)
        .map(({ name }) => name)
        .sort();
    expect(names('anon')).toEqual([]);
    expect(names('signed_in')).toEqual([
      'community_block',
      'community_create_poll',
      'community_delete_post',
      'community_join',
      'community_me',
      'community_my_polls',
      'community_poll_image',
      'community_poll_results',
      'community_polls_to_vote',
      'community_recipe_list',
      'community_report',
      'community_share_recipe',
      'community_unblock',
      'community_use_recipe',
      'community_vote',
      'create_project',
      'delete_asset',
      'delete_project',
      'my_usage',
      'save_project',
    ]);
    expect(rows.filter(({ definer, pinned }) => definer && !pinned)).toEqual([]);
    await expect(asAna('select private.storage_used($1)', [berto])).rejects.toThrow('denied');
  });

  it('nadie se cambia el plan, la cuota ni el consumo', async () => {
    const attempts = [
      `select apply_subscription_event('evt_x','customer.subscription.updated',now(),'cus_x','sub_x','studio','active',now(),false)`,
      `select link_stripe_customer('${ana}', 'cus_x')`,
      `select release_render_seconds('${ana}', '${randomUUID()}')`,
      `select account_usage('${berto}')`,
      `select ai_status('${berto}')`,
      `select reserve_ai_request('${ana}', 'fix')`,
      `select close_ai_request('${ana}', '${randomUUID()}', 'released')`,
      `update ai_limits set requests_per_month = 1000000`,
      `update plans set storage_bytes = 1`,
      `update subscriptions set plan_id = 'studio'`,
      `insert into usage_ledger (owner_id, kind, reason, amount, reference) values ('${ana}', 'render_seconds', 'release', -1, '${ana}')`,
    ];
    for (const sql of attempts) await expect(asAna(sql), sql).rejects.toThrow('permission denied');
  });

  it('sin sesión, las funciones de usuario responden 401', async () => {
    const call = db.caller('authenticated')('my_usage', {});
    await expect(call).rejects.toMatchObject({ code: 'not_authenticated', status: 401 });
  });

  async function firstColumn(table: string) {
    const { rows } = await db.owner.query<{ name: string }>(
      `select attname as name from pg_attribute where attrelid = $1::regclass and attnum = 1`,
      [`public.${table}`],
    );
    return rows[0]?.name ?? '';
  }
});
