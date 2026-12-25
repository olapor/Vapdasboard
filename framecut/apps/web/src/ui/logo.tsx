import { cx } from './cx';

/** Un fotograma partido por un corte en diagonal. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cx('size-6 shrink-0', className)}>
      <path className="fill-ink" d="M3 3.5h11L9.5 16.5H3z" />
      <path className="fill-edge" d="M14.6 7.5H21v13H10.1z" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2">
      <LogoMark />
      <span className="text-[15px] font-bold tracking-wide [font-stretch:125%]">FRAMECUT</span>
    </span>
  );
}
