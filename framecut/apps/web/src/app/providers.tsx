'use client';

import type { ReactNode } from 'react';
import { Tooltip } from 'radix-ui';
import { LocaleProvider } from '@/i18n';
import type { Locale } from '@/i18n/locale';
import { CloudFeaturesContext } from '@/features/account/cloud-features';
import type { CloudFeatures } from '@/features/account/cloud-features';
import { useServiceWorker } from '@/pwa/service-worker';

interface ProvidersProps {
  locale: Locale;
  cloud: CloudFeatures;
  children: ReactNode;
}

export function Providers({ locale, cloud, children }: ProvidersProps) {
  useServiceWorker();
  return (
    <LocaleProvider locale={locale}>
      <CloudFeaturesContext value={cloud}>
        <Tooltip.Provider delayDuration={400}>{children}</Tooltip.Provider>
      </CloudFeaturesContext>
    </LocaleProvider>
  );
}
