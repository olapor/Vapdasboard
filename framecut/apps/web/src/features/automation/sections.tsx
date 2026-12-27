'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChartNoAxesColumn, Film, Scissors, UsersRound } from 'lucide-react';
import { useMessages } from '@/i18n';

/** Menú de la aplicación. En un teléfono va abajo, junto al pulgar. */
export function Sections() {
  const t = useMessages();
  const path = usePathname();
  const sections = [
    { href: '/automatizar', label: t.joint.automate, Icon: Scissors },
    { href: '/', label: t.joint.projects, Icon: Film },
    { href: '/canal', label: t.joint.channel, Icon: ChartNoAxesColumn },
    { href: '/comunidad', label: t.joint.community, Icon: UsersRound },
  ];
  return (
    <nav
      aria-label={t.joint.sections}
      className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-stage pb-[env(safe-area-inset-bottom)] sm:static sm:gap-6 sm:border-0 sm:p-0"
    >
      {sections.map(({ href, label, Icon }) => (
        <Link
          key={href}
          href={href}
          prefetch={false}
          aria-current={path === href ? 'page' : undefined}
          className="group relative flex h-16 grow basis-0 flex-col items-center justify-center gap-1 text-xs font-medium text-muted hover:text-ink aria-[current=page]:text-ink sm:h-11 sm:grow-0 sm:basis-auto sm:text-sm"
        >
          {/* La marca del corte, encima de donde se está. */}
          <span
            aria-hidden="true"
            className="absolute top-0 h-1 w-9 -skew-x-[19deg] bg-edge opacity-0 group-aria-[current=page]:opacity-100 sm:top-auto sm:bottom-0"
          />
          <Icon className="size-6 sm:hidden" strokeWidth={1.75} aria-hidden="true" />
          {label}
        </Link>
      ))}
    </nav>
  );
}
