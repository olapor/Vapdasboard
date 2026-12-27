'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { AccountLink } from '@/features/account/account-link';
import { PasskeyOffer } from '@/features/account/passkey-ui';
import { LanguageSelect } from '@/i18n/language-select';
import { JointLogo } from './brand';
import { Sections } from './sections';
import { Tour } from './tour';

interface JointShellProps {
  /** Faltan cuando la pantalla pone el suyo. */
  title?: string;
  intro?: string;
  children: ReactNode;
}

/** Marco común de crear, el canal y la comunidad. */
export function JointShell({ title, intro, children }: JointShellProps) {
  const path = usePathname();
  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 pb-20 sm:px-8 sm:pb-0">
      <header className="flex h-16 items-center justify-between gap-4">
        <JointLogo />
        <Sections />
        <div className="flex items-center gap-2">
          <AccountLink />
          <div className="max-sm:hidden">
            <LanguageSelect />
          </div>
        </div>
      </header>
      <main className="flex grow flex-col pb-10">
        {path === '/automatizar' && <PasskeyOffer />}
        {title && (
          <h1 className="mt-5 font-wide text-[2rem] leading-[1.05] font-extrabold text-balance sm:mt-10 sm:text-5xl">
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
