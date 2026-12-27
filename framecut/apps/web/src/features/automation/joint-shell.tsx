'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowLeft, ChartNoAxesColumn, UsersRound, Wand2 } from 'lucide-react';
import { AccountLink } from '@/features/account/account-link';
import { useMessages } from '@/i18n';
import { LanguageSelect } from '@/i18n/language-select';
import { iconButtonClass } from '@/ui/icon-button';
import { JointLogo } from './brand';
import { Tour } from './tour';

interface JointShellProps {
  /** Faltan cuando la pantalla pone el suyo. */
  title?: string;
  intro?: string;
  children: ReactNode;
}

/** Marco común de crear, el canal y la comunidad. En un teléfono, el menú va abajo, junto al pulgar. */
export function JointShell({ title, intro, children }: JointShellProps) {
  const t = useMessages();
  const path = usePathname();
  const sections = [
    { href: '/automatizar', label: t.joint.automate, Icon: Wand2 },
    { href: '/canal', label: t.joint.channel, Icon: ChartNoAxesColumn },
    { href: '/comunidad', label: t.joint.community, Icon: UsersRound },
  ];
  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 pb-20 sm:px-8 sm:pb-0">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
        <div className="flex min-w-0 items-center gap-1">
          <Link href="/" aria-label={t.editor.backToProjects} className={iconButtonClass}>
            <ArrowLeft className="size-4" aria-hidden="true" />
          </Link>
          <JointLogo />
        </div>
        <nav
          aria-label={t.joint.sections}
          className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] sm:static sm:gap-1 sm:rounded-full sm:border-0 sm:p-1"
        >
          {sections.map(({ href, label, Icon }) => (
            <Link
              key={href}
              href={href}
              prefetch={false}
              aria-current={path === href ? 'page' : undefined}
              className="flex h-16 grow basis-0 flex-col items-center justify-center gap-1 text-xs font-medium text-muted hover:text-ink aria-[current=page]:text-edge sm:h-9 sm:grow-0 sm:basis-auto sm:flex-row sm:gap-2 sm:rounded-full sm:px-4 sm:text-sm sm:aria-[current=page]:bg-hover sm:aria-[current=page]:text-ink"
            >
              <Icon className="size-5 sm:size-4" aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <AccountLink />
          <div className="max-sm:hidden">
            <LanguageSelect />
          </div>
        </div>
      </header>
      <main className="flex grow flex-col pb-10">
        {title && (
          <h1 className="mt-5 text-3xl font-bold text-balance font-wide sm:mt-10 sm:text-4xl">
            {title}
          </h1>
        )}
        {intro && <p className="mt-2 mb-6 max-w-prose text-base text-muted">{intro}</p>}
        {children}
      </main>
      <footer className="flex items-center justify-center gap-5 py-6">
        <Tour automatic={path === '/automatizar'} />
        <div className="sm:hidden">
          <LanguageSelect />
        </div>
      </footer>
    </div>
  );
}
