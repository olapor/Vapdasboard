'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Broadcast, ChartNoAxesColumn, Film, Scissors, ShoppingBag, UsersRound } from '@/ui/icons';
import { useMessages } from '@/i18n';

/** Menú de la aplicación. En un teléfono va abajo, junto al pulgar. */
export function Sections() {
  const t = useMessages();
  const path = usePathname();
  const sections = [
    { href: '/automatizar', label: t.joint.automate, Icon: Scissors },
    { href: '/', label: t.joint.projects, Icon: Film },
    { href: '/directos', label: t.live.title, Icon: Broadcast },
    { href: '/canal', label: t.joint.channel, Icon: ChartNoAxesColumn },
    { href: '/comunidad', label: t.joint.community, Icon: UsersRound },
    { href: '/tienda', label: t.shop.title, Icon: ShoppingBag },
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
          aria-current={
            path === href || (href !== '/' && path.startsWith(`${href}/`)) ? 'page' : undefined
          }
          className="group relative flex h-16 grow basis-0 flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium tracking-tight text-muted hover:text-ink aria-[current=page]:text-ink sm:h-11 sm:grow-0 sm:basis-auto sm:text-sm sm:tracking-normal"
        >
          {/* La marca del corte, encima de donde se está. */}
          <span
            aria-hidden="true"
            className="absolute top-0 h-1 w-9 -skew-x-[19deg] bg-edge opacity-0 group-aria-[current=page]:opacity-100 sm:top-auto sm:bottom-0"
          />
          <Icon className="size-6 sm:hidden" aria-hidden="true" />
          {label}
        </Link>
      ))}
    </nav>
  );
}
