import type { ReactNode } from 'react';
import { LogoMark } from './logo';

interface NoticeProps {
  title: string;
  children: ReactNode;
  action: ReactNode;
}

/** Pantalla completa para un estado que impide continuar. */
export function Notice({ title, children, action }: NoticeProps) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <LogoMark className="size-10" />
      <h1 className="text-2xl font-semibold text-balance font-wide">{title}</h1>
      <div className="text-base text-muted">{children}</div>
      <div className="mt-2 flex flex-wrap gap-2">{action}</div>
    </main>
  );
}
