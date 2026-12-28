import 'server-only';
import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { createSupabaseCaller } from '@framecut/cloud';
import { cloudConfig, requireAccounts } from './cloud';
import { currentUser } from './session';

/** Para saber si enseñar el enlace al panel. No autoriza nada. */
export async function isAdmin(userId: string): Promise<boolean> {
  return (
    (await createSupabaseCaller(requireAccounts().database)('is_admin', { p_user: userId })) ===
    true
  );
}

/** Quien administra. Para el resto, el panel no existe. */
export const requireAdmin = cache(async (): Promise<string> => {
  if (!cloudConfig().accounts) notFound();
  const user = (await currentUser()) ?? redirect('/entrar?seguir=/panel');
  if (!(await isAdmin(user.id))) notFound();
  return user.id;
});

/** Llama a una función del panel. La base de datos vuelve a comprobar que es administrador. */
export async function callAdmin(name: `admin_${string}`, args: Record<string, unknown> = {}) {
  const p_admin = await requireAdmin();
  return createSupabaseCaller(requireAccounts().database)(name, { p_admin, ...args });
}

const plan = z.enum(['free', 'creator', 'pro', 'studio']);
const date = z.string();
const order = z.object({
  id: z.string(),
  item: z.string(),
  cents: z.number().nullable(),
  created_at: date,
});

const overviewSchema = z.object({
  users: z.number(),
  active_week: z.number(),
  paying: z.number(),
  pending_orders: z.number(),
  reports: z.number(),
  ai_used: z.number(),
  ai_limit: z.number(),
  days: z.array(z.object({ day: date, count: z.number() })),
});
const usersSchema = z.object({
  total: z.number(),
  users: z.array(
    z.object({
      id: z.string(),
      email: z.string(),
      name: z.string().nullable(),
      created_at: date,
      last_sign_in_at: date.nullable(),
      blocked: z.boolean(),
      plan,
    }),
  ),
});
const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string().nullable(),
  created_at: date,
  last_sign_in_at: date.nullable(),
  blocked: z.boolean(),
  admin: z.boolean(),
  plan,
  plan_until: date.nullable(),
  paid_by_card: z.boolean(),
  ai_used: z.number(),
  ai_limit: z.number(),
  alias: z.string().nullable(),
  purchases: z.array(
    z.object({ product: z.string(), cents: z.number(), created_at: date, manual: z.boolean() }),
  ),
  orders: z.array(order),
  log: z.array(z.object({ action: z.string(), detail: z.string(), created_at: date })),
});
const reportsSchema = z.array(
  z.object({
    kind: z.enum(['poll', 'recipe']),
    id: z.string(),
    alias: z.string(),
    content: z.string(),
    reasons: z.array(z.string()),
    hidden: z.boolean(),
    first_report: date,
  }),
);

export type AdminOrder = z.infer<typeof order> & { user_id: string; email: string };

export const readOverview = async () => overviewSchema.parse(await callAdmin('admin_overview'));
export const readUsers = async (search: string, offset: number) =>
  usersSchema.parse(await callAdmin('admin_users', { p_search: search, p_offset: offset }));
export const readUser = async (id: string) =>
  userSchema.nullable().parse(await callAdmin('admin_user', { p_user: id }));
export const readOrders = async (): Promise<AdminOrder[]> =>
  z
    .array(order.extend({ user_id: z.string(), email: z.string() }))
    .parse(await callAdmin('admin_orders'));
export const readReports = async () => reportsSchema.parse(await callAdmin('admin_reports'));
