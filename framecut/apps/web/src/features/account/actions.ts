'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import type { User } from '@supabase/supabase-js';
import { readLiveSubscriptions, readStripeCustomer, stripeClient } from '@/server/billing';
import { requireAccounts } from '@/server/cloud';
import { safeDestination } from '@/server/safe-destination';
import { currentUser, sessionClient } from '@/server/session';
import { createAdminClient, createAnonymousClient, SESSION_COOKIE } from '@/server/supabase';
import { afterCleanup } from '@/server/maintenance';
import { hasPassword } from './user';
import { describeAuthError, revealsAccount } from './auth-error';
import type { AccountErrorCode } from './auth-error';
import { displayNameSchema, emailSchema, newPasswordSchema } from './credentials';
import { isRecentRecovery } from './recovery';

export interface FormState {
  error?: AccountErrorCode;
  /** Correo escrito, para no tener que repetirlo. */
  email?: string;
  done?: boolean;
}

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
};

const returnUrl = (purpose: 'registro' | 'recuperar' | 'google', destination?: string) => {
  const url = new URL('/auth/volver', requireAccounts().siteUrl);
  url.searchParams.set('para', purpose);
  if (destination && destination !== '/') url.searchParams.set('seguir', destination);
  return url.href;
};

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const email = text(form, 'email').trim();
  const { error } = await (
    await sessionClient()
  ).auth.signInWithPassword({ email, password: text(form, 'password') });
  if (error) return { email, error: describeAuthError(error) };
  redirect(safeDestination(text(form, 'seguir')));
}

const MAX_SIGNUPS_PER_HOUR = 300;

/** Crea la cuenta ya confirmada y entra con ella. Nadie comprueba que el correo sea suyo. */
async function signUpDirectly(
  email: string,
  password: string,
): Promise<AccountErrorCode | undefined> {
  const admin = createAdminClient();
  const recent = await admin.rpc('signups_last_hour');
  if (recent.error) return describeAuthError(recent.error);
  if (Number(recent.data) >= MAX_SIGNUPS_PER_HOUR) return 'tooMany';
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  const exists = created.error !== null && revealsAccount(created.error);
  if (created.error && !exists) return describeAuthError(created.error);
  const { error } = await (await sessionClient()).auth.signInWithPassword({ email, password });
  if (!error) return undefined;
  return exists ? 'exists' : describeAuthError(error);
}

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const email = text(form, 'email').trim();
  const destination = safeDestination(text(form, 'seguir'));
  if (!emailSchema.safeParse(email).success) return { email, error: 'email' };
  const password = newPasswordSchema.safeParse(text(form, 'password'));
  if (!password.success) return { email, error: 'weakPassword' };
  // Mientras no haya un servicio de correo propio: el enlace de confirmación no llegaría a nadie.
  if (process.env['SIGNUP_WITHOUT_EMAIL'] === '1') {
    const failed = await signUpDirectly(email, password.data);
    if (failed) return { email, error: failed };
    redirect(destination);
  }
  const { data, error } = await (
    await sessionClient()
  ).auth.signUp({
    email,
    password: password.data,
    options: { emailRedirectTo: returnUrl('registro', destination) },
  });
  noteUnsentMail(error);
  if (error && !revealsAccount(error)) return { email, error: describeAuthError(error) };
  // Solo ocurre si el propietario ha desactivado la confirmación del correo.
  if (data.session) redirect(destination);
  return { email, done: true };
}

export async function resendConfirmation(_: FormState, form: FormData): Promise<FormState> {
  const email = text(form, 'email').trim();
  const { error } = await (
    await sessionClient()
  ).auth.resend({ type: 'signup', email, options: { emailRedirectTo: returnUrl('registro') } });
  noteUnsentMail(error);
  if (error && !revealsAccount(error)) return { email, error: describeAuthError(error) };
  return { email, done: true };
}

export async function requestRecovery(_: FormState, form: FormData): Promise<FormState> {
  const email = text(form, 'email').trim();
  if (!emailSchema.safeParse(email).success) return { email, error: 'email' };
  const { error } = await (
    await sessionClient()
  ).auth.resetPasswordForEmail(email, { redirectTo: returnUrl('recuperar') });
  noteUnsentMail(error);
  if (error && !revealsAccount(error)) return { email, error: describeAuthError(error) };
  return { email, done: true };
}

/** Enlace creado desde el panel. Vale una vez y caduca, como el del correo. */
export async function openRecoveryLink(form: FormData): Promise<void> {
  const { error } = await (
    await sessionClient()
  ).auth.verifyOtp({ type: 'recovery', token_hash: text(form, 'token') });
  if (error) console.error('Enlace de contraseña', error.code, error.message);
  redirect(error ? '/recuperar?aviso=caducado' : '/recuperar/nueva');
}

export async function signInWithGoogle(form: FormData): Promise<void> {
  const destination = safeDestination(text(form, 'seguir'));
  const { data, error } = await (
    await sessionClient()
  ).auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: returnUrl('google', destination), skipBrowserRedirect: true },
  });
  if (error) redirect('/entrar?aviso=google');
  redirect(data.url);
}

/** Tras abrir el enlace del correo. No pide la contraseña anterior, así que exige que el enlace sea reciente. */
export async function setRecoveredPassword(_: FormState, form: FormData): Promise<FormState> {
  if (!(await isRecentRecovery())) redirect('/recuperar?aviso=caducado');
  const error = await replacePassword(text(form, 'password'));
  if (error) return { error };
  redirect('/cuenta?aviso=contrasena');
}

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const wrong = await checkPassword(user, text(form, 'current'));
  if (wrong) return { error: wrong };
  const error = await replacePassword(text(form, 'password'));
  return error ? { error } : { done: true };
}

export async function updateName(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const name = displayNameSchema.safeParse(text(form, 'name'));
  if (!name.success) return { error: 'name' };
  const { error } = await (
    await sessionClient()
  )
    .from('profiles')
    .update({ display_name: name.data })
    .eq('user_id', user.id);
  if (error) {
    console.error(`No se pudo cambiar el nombre (${error.code})`);
    return { error: 'unknown' };
  }
  revalidatePath('/cuenta');
  return { done: true };
}

export async function signOut(): Promise<void> {
  const { error } = await (await sessionClient()).auth.signOut({ scope: 'local' });
  if (error) console.error(`Cierre de sesión: ${error.code ?? error.name}`);
  await forgetSession();
  redirect('/');
}

/**
 * Borra la cuenta y todo lo que tiene en la nube. La base de datos lo impide si hay una suscripción viva:
 * se le seguiría cobrando.
 */
export async function deleteAccount(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const confirmation = text(form, 'confirmation');
  if (hasPassword(user)) {
    const wrong = await checkPassword(user, confirmation);
    if (wrong) return { error: wrong };
  } else if (confirmation.trim().toLowerCase() !== user.email?.toLowerCase()) {
    return { error: 'confirmEmail' };
  }
  if ((await readLiveSubscriptions()).length > 0) return { error: 'subscription' };
  const stripe = stripeClient();
  const customerId = await readStripeCustomer(user.id);
  // Una página de pago abierta en otra pestaña cobraría a alguien que ya no tiene cuenta.
  try {
    if (stripe && customerId) await stripe.deleteCustomer(customerId);
  } catch (failure) {
    console.error(failure);
    return { error: 'unavailable' };
  }

  const { error } = await createAdminClient().auth.admin.deleteUser(user.id);
  if (error) return { error: describeAuthError(error) };
  afterCleanup();
  await forgetSession();
  redirect('/entrar?aviso=borrada');
}

/** La pantalla no puede decirlo sin descubrir quién tiene cuenta, pero el registro del servidor sí. */
function noteUnsentMail(error: { code?: string | undefined } | null): void {
  if (error?.code === 'over_email_send_rate_limit')
    console.warn('Cuentas: correo no enviado, límite');
}

async function requireUser(): Promise<User> {
  return (await currentUser()) ?? redirect('/entrar?seguir=/cuenta');
}

async function checkPassword(user: User, password: string): Promise<AccountErrorCode | undefined> {
  if (!hasPassword(user)) return 'credentials';
  const client = createAnonymousClient();
  const { error } = await client.auth.signInWithPassword({ email: user.email ?? '', password });
  if (!error) {
    await client.auth.signOut({ scope: 'local' });
    return undefined;
  }
  const code = describeAuthError(error);
  return code === 'credentials' ? 'currentPassword' : code;
}

async function replacePassword(value: string): Promise<AccountErrorCode | undefined> {
  const password = newPasswordSchema.safeParse(value);
  if (!password.success) return 'weakPassword';
  const { auth } = await sessionClient();
  const { error } = await auth.updateUser({ password: password.data });
  if (error) return describeAuthError(error);
  // Quien cambia la contraseña suele querer echar a otro.
  await auth.signOut({ scope: 'others' });
  return undefined;
}

/** Aunque el servicio de cuentas no responda, este navegador deja de tener la sesión. */
async function forgetSession(): Promise<void> {
  const store = await cookies();
  for (const { name } of store.getAll()) if (name.startsWith(SESSION_COOKIE)) store.delete(name);
}
