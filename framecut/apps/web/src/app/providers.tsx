'use client';

import type { ReactNode } from 'react';
import { Tooltip } from 'radix-ui';
import { LocaleProvider } from '@/i18n';
import type { Locale } from '@/i18n/locale';
import { CloudFeaturesContext } from '@/features/account/cloud-features';
import type { CloudFeatures } from '@/features/account/cloud-features';
import { OpeningLock } from '@/features/account/passkey-ui';
import { IconContext } from '@/ui/icons';
import { Splash } from '@/ui/splash';
import { useServiceWorker } from '@/pwa/service-worker';

interface ProvidersProps {
  locale: Locale;
  cloud: CloudFeatures;
  children: ReactNode;
}

const ICONS = { weight: 'bold' } as const;

export function Providers({ locale, cloud, children }: ProvidersProps) {
  useServiceWorker();
  return (
    <LocaleProvider locale={locale}>
      <CloudFeaturesContext value={cloud}>
        <IconContext value={ICONS}>
          <Tooltip.Provider delayDuration={400}>
            <OpeningLock>{children}</OpeningLock>
            <Splash />
          </Tooltip.Provider>
        </IconContext>
      </CloudFeaturesContext>
    </LocaleProvider>
  );
}
