'use client';

import { useActionState } from 'react';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { useMessages } from '@/i18n';
import {
  changePassword,
  requestRecovery,
  resendConfirmation,
  setRecoveredPassword,
  signIn,
  signInWithGoogle,
  signUp,
} from './actions';
import type { FormState } from './actions';
import { markOpened } from './passkey';
import { PasskeySignIn } from './passkey-ui';
import { EmailField, FormError, NewPasswordField, SubmitButton, TextField } from './form-parts';

const EMPTY: FormState = {};
const wide = 'h-14 w-full text-base pointer-coarse:h-14';
const formClass = 'flex flex-col gap-4';
const linkClass = 'rounded-ctl text-edge underline underline-offset-4';

interface EntryProps {
  destination: string;
  google: boolean;
  passkeys: boolean;
}

/** Conserva el destino al pasar de Entrar a Crear cuenta. */
const withDestination = (path: string, destination: string) =>
  destination === '/' ? path : `${path}?seguir=${encodeURIComponent(destination)}`;

function GoogleButton({ destination }: { destination: string }) {
  const t = useMessages();
  return (
    <>
      <form action={signInWithGoogle} onSubmit={markOpened} className={formClass}>
        <input type="hidden" name="seguir" value={destination} />
        <SubmitButton variant="secondary" className={wide}>
          {t.account.google}
        </SubmitButton>
      </form>
    </>
  );
}

/** Las maneras de entrar sin escribir, y debajo la de siempre. */
function OtherWays({ children }: { children: ReactNode }) {
  const t = useMessages();
  return (
    <div className="flex flex-col gap-3">
      {children}
      <p className="mt-2 text-center text-muted">{t.account.or}</p>
    </div>
  );
}

function ResendForm({ email }: { email: string }) {
  const t = useMessages();
  const [state, action] = useActionState(resendConfirmation, EMPTY);
  if (state.done) return <p role="status">{t.account.signUpSent(email)}</p>;
  return (
    <form action={action} className={formClass}>
      <input type="hidden" name="email" value={email} />
      <FormError code={state.error} />
      <SubmitButton variant="secondary">{t.account.resend}</SubmitButton>
    </form>
  );
}

export function SignInForm({ destination, google, passkeys }: EntryProps) {
  const t = useMessages();
  const [state, action] = useActionState(signIn, EMPTY);
  return (
    <>
      {(google || passkeys) && (
        <OtherWays>
          {passkeys && <PasskeySignIn destination={destination} />}
          {google && <GoogleButton destination={destination} />}
        </OtherWays>
      )}
      <form action={action} onSubmit={markOpened} className={formClass}>
        <input type="hidden" name="seguir" value={destination} />
        <EmailField defaultValue={state.email} />
        <TextField
          label={t.account.password}
          name="password"
          type="password"
          autoComplete="current-password"
        />
        <FormError code={state.error} />
        <SubmitButton className={wide}>{t.account.signIn}</SubmitButton>
      </form>
      {state.error === 'unconfirmed' && state.email && <ResendForm email={state.email} />}
      <p>
        <Link href="/recuperar" className={linkClass}>
          {t.account.forgot}
        </Link>
      </p>
      <p className="text-muted">
        {t.account.noAccount}{' '}
        <Link href={withDestination('/registro', destination)} className={linkClass}>
          {t.account.signUp}
        </Link>
      </p>
    </>
  );
}

function SentNotice({ children }: { children: string }) {
  const t = useMessages();
  return (
    <div role="status" className="flex flex-col gap-2 rounded-box bg-panel p-4">
      <h2 className="text-lg font-semibold">{t.account.checkMailTitle}</h2>
      <p className="text-base break-words">{children}</p>
    </div>
  );
}

export function SignUpForm({ destination, google }: Omit<EntryProps, 'passkeys'>) {
  const t = useMessages();
  const [state, action] = useActionState(signUp, EMPTY);
  if (state.done) {
    return (
      <>
        <SentNotice>{t.account.signUpSent(state.email ?? '')}</SentNotice>
        <Link href="/entrar" className={linkClass}>
          {t.account.back}
        </Link>
      </>
    );
  }
  return (
    <>
      <p className="text-base text-muted">{t.account.optional}</p>
      {google && (
        <OtherWays>
          <GoogleButton destination={destination} />
        </OtherWays>
      )}
      <form action={action} className={formClass}>
        <input type="hidden" name="seguir" value={destination} />
        <EmailField defaultValue={state.email} />
        <NewPasswordField label={t.account.password} />
        <FormError code={state.error} />
        <SubmitButton className={wide}>{t.account.signUp}</SubmitButton>
      </form>
      <p className="text-muted">
        {t.account.haveAccount}{' '}
        <Link href={withDestination('/entrar', destination)} className={linkClass}>
          {t.account.signIn}
        </Link>
      </p>
    </>
  );
}

export function RecoveryForm() {
  const t = useMessages();
  const [state, action] = useActionState(requestRecovery, EMPTY);
  return (
    <>
      {state.done ? (
        <SentNotice>{t.account.recoverySent(state.email ?? '')}</SentNotice>
      ) : (
        <form action={action} className={formClass}>
          <p className="text-base text-muted">{t.account.recoverBody}</p>
          <EmailField defaultValue={state.email} />
          <FormError code={state.error} />
          <SubmitButton className={wide}>{t.account.recoverAction}</SubmitButton>
        </form>
      )}
      <Link href="/entrar" className={linkClass}>
        {t.account.back}
      </Link>
    </>
  );
}

export function RecoveredPasswordForm() {
  const t = useMessages();
  const [state, action] = useActionState(setRecoveredPassword, EMPTY);
  return (
    <form action={action} className={formClass}>
      <NewPasswordField label={t.account.newPassword} />
      <FormError code={state.error} />
      <SubmitButton>{t.account.savePassword}</SubmitButton>
    </form>
  );
}

export function ChangePasswordForm() {
  const t = useMessages();
  const [state, action] = useActionState(changePassword, EMPTY);
  return (
    <form action={action} className={formClass}>
      <TextField
        label={t.account.currentPassword}
        name="current"
        type="password"
        autoComplete="current-password"
      />
      <NewPasswordField label={t.account.newPassword} />
      <FormError code={state.error} />
      {state.done && <p role="status">{t.account.passwordChanged}</p>}
      <SubmitButton variant="secondary" className="self-start">
        {t.account.savePassword}
      </SubmitButton>
    </form>
  );
}
