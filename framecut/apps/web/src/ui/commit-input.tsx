'use client';

import { useId, useState } from 'react';
import type { ComponentProps } from 'react';

import { cx } from './cx';

interface CommitInputProps extends Omit<
  ComponentProps<'input'>,
  'value' | 'defaultValue' | 'onChange' | 'onBlur' | 'onKeyDown'
> {
  value: string;
  /** Aplica el valor. Devuelve un mensaje si no es válido; en ese caso no se aplica. */
  onCommit: (value: string) => string | undefined;
  errorClassName?: string;
}

/** Campo que se aplica con Intro o al salir, y se descarta con Escape. */
export function CommitInput({ value, onCommit, errorClassName, ...props }: CommitInputProps) {
  const errorId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string>();

  const reset = () => {
    setDraft(null);
    setError(undefined);
  };
  const commit = () => {
    if (draft === null) return;
    const message = draft === value ? undefined : onCommit(draft);
    if (message) setError(message);
    else reset();
  };

  return (
    <>
      <input
        {...props}
        value={draft ?? value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => {
          setDraft(event.target.value);
          setError(undefined);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit();
          if (event.key === 'Escape') reset();
        }}
      />
      {error && (
        <p id={errorId} role="alert" className={cx('mt-1 text-xs text-danger', errorClassName)}>
          {error}
        </p>
      )}
    </>
  );
}
