import { useId } from 'react';
import type { ReactNode } from 'react';

interface FieldProps {
  label: string;
  children: (id: string) => ReactNode;
}

/** La etiqueta no envuelve al control: si lo hiciera, el mensaje de error pasaría a ser su nombre. */
export function Field({ label, children }: FieldProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-muted">
        {label}
      </label>
      {children(id)}
    </div>
  );
}
