'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { CloudError } from '@framecut/cloud';
import { callAdmin, requireAdmin } from '@/server/admin';
import { readStripeCustomer, stripeClient } from '@/server/billing';
import { requireAccounts } from '@/server/cloud';
import { afterCleanup } from '@/server/maintenance';
import { createAdminClient } from '@/server/supabase';

/** El panel es solo para el propietario: sus textos están en español. */
export interface AdminResult {
  message?: string;
  error?: string;
  link?: string;
}

const ERRORS: Record<string, string> = {
  order_handled: 'Ese pedido ya estaba atendido.',
  paid_by_card: 'Lo paga con tarjeta: cámbialo o devuélvelo en Stripe.',
  target_is_admin: 'Es una cuenta de administrador: no se puede desde aquí.',
  account_not_found: 'Esa cuenta ya no existe.',
  invalid_request: 'Revisa lo que has escrito.',
};

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
};

const userId = (form: FormData) => {
  const id = z.uuid().safeParse(text(form, 'user'));
  if (!id.success) throw new CloudError('account_not_found', 404);
  return id.data;
};

/** Hace el cambio y cuenta cómo ha ido. Antes de nada, comprueba que es administrador. */
async function attempt(change: () => Promise<AdminResult>): Promise<AdminResult> {
  await requireAdmin();
  try {
    const result = await change();
    revalidatePath('/panel', 'layout');
    return result;
  } catch (error) {
    const known = error instanceof CloudError ? ERRORS[error.code] : undefined;
    if (!known) console.error('Panel', error);
    return { error: known ?? 'No se ha podido. Vuelve a intentarlo.' };
  }
}

export async function handleOrder(_: AdminResult, form: FormData): Promise<AdminResult> {
  return attempt(async () => {
    const accept = text(form, 'accept') === 'si';
    await callAdmin('admin_handle_order', { p_order: text(form, 'order'), p_accept: accept });
    return { message: accept ? 'Activado.' : 'Rechazado.' };
  });
}

export async function setPlan(_: AdminResult, form: FormData): Promise<AdminResult> {
  return attempt(async () => {
    const days = Number(text(form, 'days'));
    if (!Number.isInteger(days)) return { error: 'Revisa los días.' };
    await callAdmin('admin_set_plan', {
      ...{ p_user: userId(form), p_plan: text(form, 'plan'), p_days: days },
    });
    return { message: 'Plan cambiado.' };
  });
}

export async function setProduct(_: AdminResult, form: FormData): Promise<AdminResult> {
  return attempt(async () => {
    const give = text(form, 'give') === 'si';
    await callAdmin('admin_set_product', {
      ...{ p_user: userId(form), p_product: text(form, 'product'), p_give: give },
    });
    return { message: give ? 'Ya lo tiene.' : 'Quitado.' };
  });
}

export async function setName(_: AdminResult, form: FormData): Promise<AdminResult> {
  return attempt(async () => {
    const name = text(form, 'name');
    if (name.length > 80) return { error: 'Como mucho, 80 letras.' };
    await callAdmin('admin_set_name', { p_user: userId(form), p_name: name });
    return { message: 'Nombre cambiado.' };
  });
}

export async function setAiLimit(_: AdminResult, form: FormData): Promise<AdminResult> {
  return attempt(async () => {
    const limit = Number(text(form, 'limit'));
    if (text(form, 'limit') === '' || !Number.isInteger(limit))
      return { error: 'Escribe un número.' };
    await callAdmin('admin_set_ai_limit', { p_limit: limit });
    return { message: 'Límite cambiado.' };
  });
}

export async function reviewPost(_: AdminResult, form: FormData): Promise<AdminResult> {
  return attempt(async () => {
    const keep = text(form, 'keep') === 'si';
    await callAdmin('admin_review', {
      ...{ p_kind: text(form, 'kind'), p_post: text(form, 'post'), p_keep: keep },
    });
    return { message: keep ? 'Se queda publicado.' : 'Borrado.' };
  });
}

/** Enlace para que esa persona elija contraseña. Se le manda a mano: aquí nunca se ve ninguna. */
export async function createRecoveryLink(_: AdminResult, form: FormData): Promise<AdminResult> {
  return attempt(async () => {
    const id = userId(form);
    const email = await callAdmin('admin_check_target', { p_user: id });
    const { data, error } = await createAdminClient().auth.admin.generateLink({
      type: 'recovery',
      email: String(email),
    });
    if (error) throw error;
    await callAdmin('admin_note', { p_user: id, p_action: 'recovery_link' });
    const link = new URL('/recuperar/enlace', requireAccounts().siteUrl);
    // Detrás de la almohadilla: no llega a ningún registro de visitas.
    link.hash = data.properties.hashed_token;
    return { link: link.href, message: 'Mándaselo solo a esa persona. Sirve una vez.' };
  });
}

export async function setBlocked(_: AdminResult, form: FormData): Promise<AdminResult> {
  return attempt(async () => {
    const id = userId(form);
    const block = text(form, 'block') === 'si';
    await callAdmin('admin_check_target', { p_user: id });
    const { error } = await createAdminClient().auth.admin.updateUserById(id, {
      ban_duration: block ? '876000h' : 'none',
    });
    if (error) throw error;
    await callAdmin('admin_note', { p_user: id, p_action: block ? 'blocked' : 'unblocked' });
    return { message: block ? 'Bloqueada: ya no puede entrar.' : 'Ya puede entrar otra vez.' };
  });
}

export async function deleteUser(_: AdminResult, form: FormData): Promise<AdminResult> {
  const result = await attempt(async () => {
    const id = userId(form);
    const email = String(await callAdmin('admin_check_target', { p_user: id }));
    if (text(form, 'confirmation').toLowerCase() !== email.toLowerCase())
      return { error: 'Ese no es el correo de esta cuenta.' };
    await callAdmin('admin_prepare_deletion', { p_user: id });
    const stripe = stripeClient();
    const customer = stripe && (await readStripeCustomer(id));
    if (stripe && customer) await stripe.deleteCustomer(customer);
    const { error } = await createAdminClient().auth.admin.deleteUser(id);
    if (error) throw error;
    await callAdmin('admin_note', { p_user: id, p_action: 'deleted' });
    afterCleanup();
    return {};
  });
  if (result.error) return result;
  redirect('/panel/usuarios');
}
