import type { Metadata } from 'next';
import { AUTOMATION_NAME } from '@/features/automation/brand';
import { ChannelScreen } from '@/features/channel/channel-screen';
import { Welcome } from '@/features/automation/welcome';
import { getMessages } from '@/i18n/server';
import { needsSignIn } from '@/server/membership';

export async function generateMetadata(): Promise<Metadata> {
  const { title, intro } = (await getMessages()).channel;
  const name = `FRAMECUT × ${AUTOMATION_NAME}`;
  return { title: { absolute: `${title} · ${name}` }, description: intro };
}

export default async function Page() {
  if (await needsSignIn()) return <Welcome destination="/canal" />;
  return <ChannelScreen />;
}
