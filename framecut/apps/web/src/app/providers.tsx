'use client';

import type { ReactNode } from 'react';
import { Tooltip } from 'radix-ui';
import { LocaleProvider } from '@/i18n';
import type { Locale } from '@/i18n/locale';
import { useServiceWorker } from '@/pwa/service-worker';

export function Providers({ locale, children }: { locale: Locale; children: ReactNode }) {
  useServiceWorker();
  return (
    <LocaleProvider locale={locale}>
      <Tooltip.Provider delayDuration={400}>{children}</Tooltip.Provider>
    </LocaleProvider>
  );
}
