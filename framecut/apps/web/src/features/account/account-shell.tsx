import Link from 'next/link';
import type { ReactNode } from 'react';
import { getMessages } from '@/i18n/server';
import { LanguageSelect } from '@/i18n/language-select';
import { cx } from '@/ui/cx';
import { Logo } from '@/ui/logo';

interface AccountShellProps {
  title: string;
  wide?: boolean;
  children: ReactNode;
}

/** Marco de las pantallas de cuenta: siempre se puede volver a los proyectos. */
export async function AccountShell({ title, wide = false, children }: AccountShellProps) {
  const t = await getMessages();
  return (
    <div className="mx-auto flex min-h-dvh max-w-7xl flex-col px-4 sm:px-8">
      <header className="flex h-16 items-center justify-between">
        <Link href="/" className="rounded-ctl">
          <Logo />
          <span className="sr-only">: {t.goToProjects}</span>
        </Link>
        <LanguageSelect />
      </header>
      <main
        className={cx(
          'mx-auto flex w-full flex-col gap-6 py-8 sm:py-14',
          wide ? 'max-w-5xl' : 'max-w-sm',
        )}
      >
        <h1 className="text-[2rem] leading-[1.05] font-extrabold text-balance font-wide">
          {title}
        </h1>
        {children}
      </main>
    </div>
  );
}
