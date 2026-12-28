'use client';

import { useId } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import type { AccountErrorCode } from './auth-error';
import { MIN_PASSWORD } from './credentials';

interface TextFieldProps extends ComponentProps<'input'> {
  label: string;
  hint?: string;
}

export function TextField({ label, hint, ...props }: TextFieldProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-medium">
        {label}
      </label>
      <input
        id={id}
        required
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="field h-12 px-3.5 text-base pointer-coarse:h-14"
        {...props}
      />
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

export function EmailField(props: ComponentProps<'input'>) {
  const t = useMessages();
  return (
    <TextField
      label={t.account.email}
      name="email"
      type="email"
      autoComplete="email"
      maxLength={254}
      {...props}
    />
  );
}

export function NewPasswordField({ label }: { label: string }) {
  const t = useMessages();
  return (
    <TextField
      label={label}
      hint={t.account.passwordHint(MIN_PASSWORD)}
      name="password"
      type="password"
      autoComplete="new-password"
      minLength={MIN_PASSWORD}
      maxLength={72}
    />
  );
}

export function FormError({ code }: { code: AccountErrorCode | undefined }) {
  const t = useMessages();
  if (!code) return null;
  return (
    <p role="alert" className="text-danger">
      {t.account.errors[code]}
    </p>
  );
}

export function SubmitButton({
  children,
  ...props
}: ComponentProps<typeof Button> & { children: ReactNode }) {
  const t = useMessages();
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} {...props}>
      {pending ? t.account.working : children}
    </Button>
  );
}
