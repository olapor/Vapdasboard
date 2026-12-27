'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { currentUser, sessionClient } from '@/server/session';
import { describeAuthError } from './auth-error';
import type { AccountErrorCode } from './auth-error';

/** Lo que el navegador necesita para pedir la cara o la huella. Nada de esto es secreto. */
export type Challenge = { id: string; options: object } | { error: AccountErrorCode };
export interface Outcome {
  error?: AccountErrorCode;
}

const answerSchema = z.object({
  id: z.uuid(),
  credential: z.looseObject({ id: z.string().max(2048), response: z.looseObject({}) }),
});
type Verify<Method extends 'verifyAuthentication' | 'verifyRegistration'> = Parameters<
  Awaited<ReturnType<typeof sessionClient>>['auth']['passkey'][Method]
>[0]['credential'];

export async function startPasskeySignIn(): Promise<Challenge> {
  const { data, error } = await (await sessionClient()).auth.passkey.startAuthentication();
  if (error) return { error: describeAuthError(error) };
  return { id: data.challenge_id, options: data.options };
}

export async function finishPasskeySignIn(answer: unknown): Promise<Outcome> {
  const { id, credential } = answerSchema.parse(answer);
  const { error } = await (
    await sessionClient()
  ).auth.passkey.verifyAuthentication({
    challengeId: id,
    credential: credential as unknown as Verify<'verifyAuthentication'>,
  });
  return error ? { error: describeAuthError(error) } : {};
}

export async function startPasskeyRegistration(): Promise<Challenge> {
  if (!(await currentUser())) return { error: 'passkey' };
  const { data, error } = await (await sessionClient()).auth.passkey.startRegistration();
  if (error) return { error: describeAuthError(error) };
  return { id: data.challenge_id, options: data.options };
}

export async function finishPasskeyRegistration(answer: unknown): Promise<Outcome> {
  if (!(await currentUser())) return { error: 'passkey' };
  const { id, credential } = answerSchema.parse(answer);
  const { error } = await (
    await sessionClient()
  ).auth.passkey.verifyRegistration({
    challengeId: id,
    credential: credential as unknown as Verify<'verifyRegistration'>,
  });
  if (error) return { error: describeAuthError(error) };
  revalidatePath('/cuenta');
  return {};
}

export async function removePasskey(form: FormData): Promise<void> {
  if (!(await currentUser())) return;
  const passkeyId = z.uuid().parse(form.get('id'));
  const { error } = await (await sessionClient()).auth.passkey.delete({ passkeyId });
  if (error) console.error(`Llave de acceso: ${error.code ?? error.name}`);
  revalidatePath('/cuenta');
}
