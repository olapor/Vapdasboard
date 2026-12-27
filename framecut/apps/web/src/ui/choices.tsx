import type { CSSProperties } from 'react';
import { cx } from './cx';

interface ChoicesProps<T extends string> {
  label: string;
  value: T;
  options: readonly { value: T; label: string; style?: CSSProperties }[];
  onChange: (value: T) => void;
}

/** Como un desplegable, pero con todo a la vista: se prueba una opción tras otra a un toque. */
export function Choices<T extends string>({ label, value, options, onChange }: ChoicesProps<T>) {
  return (
    <div role="group" aria-label={label} className="shrink-0">
      <p aria-hidden="true" className="mb-1.5 text-[0.8125rem] text-muted">
        {label}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
            style={option.style}
            className={cx(
              'h-8 rounded-full px-3 text-[0.8125rem] font-medium transition active:scale-95 disabled:pointer-events-none pointer-coarse:h-11 pointer-coarse:px-4',
              option.value === value ? 'bg-ink text-well' : 'bg-raised text-ink hover:bg-hover',
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
