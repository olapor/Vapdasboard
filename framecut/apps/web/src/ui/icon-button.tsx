'use client';

import type { ComponentProps, ReactNode } from 'react';
import { Tooltip } from 'radix-ui';
import { cx } from './cx';

export const iconButtonClass =
  'inline-flex size-8 shrink-0 items-center justify-center rounded-ctl text-ink transition-colors hover:bg-hover pointer-coarse:size-11';

interface IconButtonProps extends Omit<ComponentProps<'button'>, 'aria-label' | 'children'> {
  label: string;
  hint?: string | undefined;
  children: ReactNode;
}

/** Botón de icono con nombre accesible y ayuda emergente. */
export function IconButton({ label, hint, className, children, ...props }: IconButtonProps) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          aria-label={label}
          className={cx(
            iconButtonClass,
            // `aria-disabled` conserva el foco: con `disabled`, deshacer lo último lo perdería.
            'aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:bg-transparent',
            className,
          )}
          {...props}
        >
          {children}
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          sideOffset={6}
          className="z-50 flex gap-2 rounded-ctl bg-hover px-2 py-1 text-xs text-ink"
        >
          {label}
          {hint && <span className="text-muted">{hint}</span>}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
