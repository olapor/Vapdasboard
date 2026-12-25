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
  const [rejected, setRejected] = useState<{ message: string; value: string }>();
  // Si el valor cambia por otra vía, lo que se rechazó ya no viene al caso.
  const stale = rejected !== undefined && rejected.value !== value;
  const error = stale ? undefined : rejected?.message;
  const text = stale ? null : draft;

  const reset = () => {
    setDraft(null);
    setRejected(undefined);
  };
  const commit = () => {
    if (text === null) return;
    const message = text === value ? undefined : onCommit(text);
    if (message) setRejected({ message, value });
    else reset();
  };

  return (
    <>
      <input
        {...props}
        value={text ?? value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => {
          setDraft(event.target.value);
          setRejected(undefined);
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
