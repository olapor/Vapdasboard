'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cx } from '@/ui/cx';

const TABS = [
  ['/panel', 'Resumen'],
  ['/panel/usuarios', 'Usuarios'],
  ['/panel/denuncias', 'Denuncias'],
] as const;

export function PanelNav() {
  const path = usePathname();
  return (
    <nav aria-label="Panel" className="grid grid-cols-3 gap-1 rounded-box bg-panel p-1">
      {TABS.map(([href, label]) => {
        const current = href === '/panel' ? path === href : path.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? 'page' : undefined}
            className={cx(
              'flex h-11 items-center justify-center rounded-ctl font-semibold',
              current ? 'bg-raised text-ink' : 'text-muted hover:text-ink',
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
