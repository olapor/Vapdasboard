import { cx } from './cx';

/** Un fotograma partido por un corte en diagonal. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cx('size-6 shrink-0', className)}>
      <path
        className="fill-ink"
        d="M5.5 3H13L8.6 17H5.5A2.5 2.5 0 0 1 3 14.5v-9A2.5 2.5 0 0 1 5.5 3z"
      />
      <path
        className="fill-edge"
        d="M15.4 7h3.1A2.5 2.5 0 0 1 21 9.5v9a2.5 2.5 0 0 1-2.5 2.5H11z"
      />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2">
      <LogoMark />
      <span className="font-wide text-xl">framecut</span>
    </span>
  );
}
