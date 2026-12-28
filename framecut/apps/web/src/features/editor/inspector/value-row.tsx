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
    <div className="flex flex-wrap items-center gap-x-2.5">
      <label htmlFor={id} className="w-22 shrink-0 text-[0.8125rem] leading-tight text-muted">
        {label}
      </label>
      <div className="flex min-w-14 grow basis-0">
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
      </div>
      <CommitInput
        id={id}
        className="h-7 w-13 shrink-0 rounded-[6px] border border-transparent bg-raised px-1.5 text-right tabular-nums transition-colors hover:border-control focus:border-control disabled:opacity-50 aria-invalid:border-danger pointer-coarse:h-11 pointer-coarse:w-15 pointer-coarse:text-base"
        inputMode="decimal"
        autoComplete="off"
        disabled={disabled}
        value={String(rounded(value))}
        onCommit={commitText}
        errorClassName="order-last w-full"
      />
      {children}
    </div>
  );
}
