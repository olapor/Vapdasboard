import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { createProject } from '@framecut/core';
import type { ProjectDocument } from '@framecut/core';
import pg from 'pg';
import { inject } from 'vitest';
import { createCloudDatabase, toCloudError } from '../../src';
import type { CallFunction } from '../../src';

export const socket = inject('postgresSocket');

const MIGRATIONS = new URL('../../../../supabase/migrations/', import.meta.url);

/**
 * Lo que Supabase trae ya hecho. Los permisos por defecto son los suyos, demasiado amplios: si una
 * migración olvidara cerrarlos, aquí se notaría igual que allí.
 */
const SUPABASE = `
  create schema auth authorization supabase_auth_admin;
  create table auth.users (
    id uuid primary key, email text, created_at timestamptz default now(),
    last_sign_in_at timestamptz, banned_until timestamptz);
  alter table auth.users owner to supabase_auth_admin;
  grant usage on schema auth to anon, authenticated, service_role, postgres;
  grant all on auth.users to postgres;
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  alter schema public owner to postgres;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges for role postgres in schema public
    grant all on tables to anon, authenticated, service_role;
  alter default privileges for role postgres in schema public
    grant all on sequences to anon, authenticated, service_role;
  alter default privileges for role postgres in schema public
    grant all on functions to anon, authenticated, service_role;
`;

pg.types.setTypeParser(pg.types.builtins.INT8, Number);

type Role = 'anon' | 'authenticated' | 'service_role' | 'supabase_auth_admin';
type Rows = Record<string, unknown>[];

export class TestDatabase {
  private constructor(
    /** Dueño de las tablas. Solo para preparar y comprobar: se salta RLS. */
    readonly owner: pg.Pool,
    private readonly api: pg.Pool,
    private readonly disconnect: () => Promise<void>,
  ) {}

  /** Base de datos nueva. No se borra: desaparece con el servidor temporal. */
  static async create(): Promise<TestDatabase> {
    const host = socket ?? '';
    const database = `prueba_${randomUUID().replaceAll('-', '')}`;
    const admin = new pg.Client({ host, user: 'supabase_admin', database: 'postgres' });
    await admin.connect();
    await admin.query(`create database ${database} owner postgres`);
    await admin.end();
    const setup = new pg.Client({ host, user: 'supabase_admin', database });
    await setup.connect();
    await setup.query(SUPABASE);
    await setup.end();

    const owner = new pg.Pool({ host, user: 'postgres', database });
    // El archivo que se pega en Supabase, y no las migraciones sueltas: así se prueba lo que se instala.
    const install = readFileSync(new URL('../instalar.sql', MIGRATIONS), 'utf8');
    const files = readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql'));
    const missing = files.filter(
      (name) => !install.includes(readFileSync(new URL(name, MIGRATIONS), 'utf8')),
    );
    if (missing.length > 0) {
      throw new Error(`Ejecuta supabase/generar-instalar.sh: falta ${missing.join()}`);
    }
    await owner.query(install);
    const api = new pg.Pool({ host, user: 'authenticator', database, max: 20 });
    return new TestDatabase(owner, api, async () => {
      await owner.end();
      await api.end();
    });
  }

  close = () => this.disconnect();

  /** Ejecuta como lo hace PostgREST: papel e identidad fijados dentro de la transacción. */
  async as(role: Role, userId: string | null, sql: string, values: unknown[] = []): Promise<Rows> {
    const client = await this.api.connect();
    try {
      await client.query('begin');
      await client.query(`set local role ${role}`);
      await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId ?? '']);
      const result = await client.query<Record<string, unknown>>(sql, values);
      await client.query('commit');
      return result.rows;
    } catch (error) {
      await client.query('rollback');
      throw toCloudError(error) ?? error;
    } finally {
      client.release();
    }
  }

  caller =
    (role: Role, userId: string | null = null): CallFunction =>
    async (name, args) => {
      const names = Object.keys(args);
      const list = names.map((argument, index) => `${argument} => $${index + 1}`).join(', ');
      const rows = await this.as(
        role,
        userId,
        `select public.${name}(${list}) as result`,
        Object.values(args),
      );
      return rows[0]?.['result'];
    };

  /** Las funciones de servidor, con el papel que tiene la clave secreta. */
  server = createCloudDatabase(this.caller('service_role'));

  /** Alta como la hace el servicio de autenticación. */
  async signUp(): Promise<string> {
    const id = randomUUID();
    await this.as('supabase_auth_admin', null, 'insert into auth.users (id) values ($1)', [id]);
    return id;
  }

  async deleteAccount(id: string) {
    await this.as('supabase_auth_admin', null, 'delete from auth.users where id = $1', [id]);
  }

  user = (id: string) => ({
    query: (sql: string, values?: unknown[]) => this.as('authenticated', id, sql, values),
    create: (document: ProjectDocument) =>
      this.caller('authenticated', id)('create_project', { p_document: document }),
    save: (document: ProjectDocument, revision: number) =>
      this.caller('authenticated', id)('save_project', {
        p_document: document,
        p_expected_revision: revision,
      }),
    removeProject: (project: string) =>
      this.caller('authenticated', id)('delete_project', { p_project: project }),
    removeAsset: (asset: string) =>
      this.caller('authenticated', id)('delete_asset', { p_asset: asset }),
  });

  async newProject(ownerId: string, assetIds: string[] = []): Promise<ProjectDocument> {
    const document = newDocument(assetIds);
    await this.user(ownerId).create(document);
    return document;
  }

  async count(table: string, where = 'true', values: unknown[] = []): Promise<number> {
    const { rows } = await this.owner.query<{ total: number }>(
      `select count(*) as total from public.${table} where ${where}`,
      values,
    );
    return rows[0]?.total ?? 0;
  }

  /** Suscripción vigente, por el mismo camino que un webhook. */
  async subscribe(ownerId: string, plan: 'creator' | 'pro' | 'studio', status = 'active') {
    const customer = `cus_${randomUUID().slice(0, 8)}`;
    await this.server.linkStripeCustomer(ownerId, customer);
    const subscription = `sub_${randomUUID().slice(0, 8)}`;
    await this.caller('service_role')('apply_subscription_event', {
      p_event_id: `evt_${randomUUID().slice(0, 8)}`,
      p_event_type: 'customer.subscription.created',
      p_event_at: new Date().toISOString(),
      p_customer_id: customer,
      p_subscription_id: subscription,
      p_plan_id: plan,
      p_status: status,
      p_period_end: new Date(Date.now() + 30 * 86_400_000).toISOString(),
      p_cancel_at_period_end: false,
    });
    return { customer, subscription };
  }
}

export function newDocument(assetIds: string[] = []): ProjectDocument {
  const document = createProject(
    { name: 'Prueba' },
    { createId: () => randomUUID(), now: new Date() },
  );
  const image = (id: string) => ({
    id,
    name: 'foto.png',
    bytes: 100,
    kind: 'image' as const,
    width: 10,
    height: 10,
  });
  return { ...document, assets: Object.fromEntries(assetIds.map((id) => [id, image(id)])) };
}

export const outcomes = async (operations: Promise<unknown>[]) =>
  (await Promise.allSettled(operations)).map((result) =>
    result.status === 'fulfilled' ? 'ok' : (result.reason as Error).message,
  );
