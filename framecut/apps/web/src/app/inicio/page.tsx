import type { Metadata } from 'next';
import { LandingPage } from '@/features/landing/landing-page';
import { getMessages } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { landing } = await getMessages();
  return { title: { absolute: `FRAMECUT · ${landing.title}` }, description: landing.intro };
}

export default function Page() {
  return <LandingPage />;
}
