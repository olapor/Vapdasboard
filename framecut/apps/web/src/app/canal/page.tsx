import type { Metadata } from 'next';
import { AUTOMATION_NAME } from '@/features/automation/brand';
import { ChannelScreen } from '@/features/channel/channel-screen';
import { getMessages } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { title, intro } = (await getMessages()).channel;
  const name = `FRAMECUT × ${AUTOMATION_NAME}`;
  return { title: { absolute: `${title} · ${name}` }, description: intro };
}

export default function Page() {
  return <ChannelScreen />;
}
