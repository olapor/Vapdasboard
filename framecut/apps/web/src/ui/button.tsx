import Link from 'next/link';
import type { ComponentProps } from 'react';
import { cx } from './cx';

type Variant = 'primary' | 'secondary' | 'danger';

const base =
  'inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-ctl px-4 text-sm font-semibold whitespace-nowrap transition active:scale-97 pointer-coarse:h-11 pointer-coarse:px-4 disabled:opacity-50';

const variants: Record<Variant, string> = {
  primary: 'bg-edge text-on-edge hover:bg-edge-strong',
  secondary: 'bg-raised text-ink hover:bg-hover',
  danger: 'bg-danger-fill text-ink hover:brightness-110',
};

interface ButtonProps extends ComponentProps<'button'> {
  variant?: Variant;
}

export function Button({ variant = 'primary', className, type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={cx(base, variants[variant], className)} {...props} />;
}

interface ButtonLinkProps extends ComponentProps<typeof Link> {
  variant?: Variant;
}

export function ButtonLink({ variant = 'primary', className, ...props }: ButtonLinkProps) {
  return <Link className={cx(base, variants[variant], className as string)} {...props} />;
}
