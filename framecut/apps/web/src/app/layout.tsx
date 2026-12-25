import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/archivo/wdth.css';
import './globals.css';
import { getLocale, getMessages } from '@/i18n/server';
import { cloudFeatures } from '@/server/cloud';
import { Providers } from './providers';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMessages();
  return {
    title: { default: 'FRAMECUT', template: '%s · FRAMECUT' },
    description: t.metaDescription,
    appleWebApp: { capable: true, title: 'FRAMECUT', statusBarStyle: 'black' },
  };
}

export const viewport: Viewport = {
  themeColor: '#141414',
  colorScheme: 'dark',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale}>
      <body>
        <Providers locale={locale} cloud={cloudFeatures()}>
          {children}
        </Providers>
      </body>
    </html>
  );
}
