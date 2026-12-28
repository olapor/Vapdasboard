'use client';

import { useActionState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { SubmitButton } from '@/features/account/form-parts';
import type { AdminResult } from './actions';

interface AdminFormProps {
  action: (previous: AdminResult, form: FormData) => Promise<AdminResult>;
  /** Lo que se manda sin enseñarlo. */
  values: Record<string, string>;
  label: string;
  variant?: ComponentProps<typeof SubmitButton>['variant'];
  children?: ReactNode;
}

/** Un cambio del panel: sus campos, un botón y cómo ha ido. */
export function AdminForm({
  action,
  values,
  label,
  variant = 'secondary',
  children,
}: AdminFormProps) {
  const [result, run] = useActionState(action, {});
  return (
    <form action={run} className="flex flex-col gap-3">
      {Object.entries(values).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
      <SubmitButton variant={variant} className="self-start">
        {label}
      </SubmitButton>
      <div role="status">
        {result.message && <p>{result.message}</p>}
        {result.link && (
          <input
            readOnly
            aria-label="Enlace"
            value={result.link}
            onFocus={(event) => event.target.select()}
            className="mt-2 field h-12 px-3.5"
          />
        )}
      </div>
      <div role="alert">{result.error && <p className="text-danger">{result.error}</p>}</div>
    </form>
  );
}
