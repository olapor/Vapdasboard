import { useId } from 'react';
import type { ReactNode } from 'react';
import { useMessages } from '@/i18n';
import { CommitInput } from '@/ui/commit-input';
import { Slider } from '@/ui/slider';

export interface ValueRowProps {
  label: string;
  value: number;
  /** Recorrido del deslizador. */
  min: number;
  max: number;
  step?: number;
  /** Lo que se admite al escribir, si es más que el recorrido del deslizador. */
  limits?: { min: number; max: number };
  onChange: (value: number) => void;
  /** Cierra el gesto: todo lo arrastrado se deshace de una vez. */
  onCommit: () => void;
  disabled?: boolean;
  /** Botones a la derecha del deslizador. */
  children?: ReactNode;
}

const rounded = (value: number) => Math.round(value * 100) / 100;

/** Deslizador con su valor al lado, que también se puede escribir. */
export function ValueRow({
  label,
  value,
  min,
  max,
  step = 1,
  limits = { min, max },
  onChange,
  onCommit,
  disabled = false,
  children,
}: ValueRowProps) {
  const t = useMessages();
  const id = useId();
  const commitText = (text: string) => {
    const typed = Number(text.trim().replace(',', '.'));
    if (text.trim() === '' || !(typed >= limits.min && typed <= limits.max)) {
      return t.clip.speedError(rounded(limits.min), rounded(limits.max));
    }
    onChange(typed);
    onCommit();
    return undefined;
  };
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <label htmlFor={id} className="min-w-0 text-muted">
          {label}
        </label>
        <CommitInput
          id={id}
          className="field h-7 w-17 shrink-0 px-1.5 text-right tabular-nums disabled:opacity-50 pointer-coarse:h-11"
          inputMode="decimal"
          autoComplete="off"
          disabled={disabled}
          value={String(rounded(value))}
          onCommit={commitText}
          errorClassName="w-full"
        />
      </div>
      <div className="flex items-center gap-1">
        <Slider
          aria-label={label}
          value={value}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          onInput={onChange}
          onCommit={onCommit}
        />
        {children}
      </div>
    </div>
  );
}
