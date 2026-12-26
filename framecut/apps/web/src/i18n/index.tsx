'use client';

import { createContext, use } from 'react';
import type { ReactNode } from 'react';
import { MESSAGES } from './locale';
import type { Locale } from './locale';

const LocaleContext = createContext<Locale>('es');

export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext value={locale}>{children}</LocaleContext>;
}

export function useLocale(): Locale {
  return use(LocaleContext);
}

export function useMessages() {
  return MESSAGES[useLocale()];
}
