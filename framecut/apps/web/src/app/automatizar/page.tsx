import type { Metadata } from 'next';
import { AUTOMATION_NAME } from '@/features/automation/brand';
import { AutomationScreen } from '@/features/automation/automation-screen';
import { Welcome } from '@/features/automation/welcome';
import { getMessages } from '@/i18n/server';
import { needsSignIn } from '@/server/membership';

export async function generateMetadata(): Promise<Metadata> {
  const { automation, joint } = await getMessages();
  const name = `FRAMECUT × ${AUTOMATION_NAME}`;
  return { title: { absolute: `${joint.automate} · ${name}` }, description: automation.intro };
}

export default async function Page({ searchParams }: PageProps<'/automatizar'>) {
  const { aviso } = await searchParams;
  if (await needsSignIn()) return <Welcome destination="/automatizar" />;
  return <AutomationScreen notice={typeof aviso === 'string' ? aviso : undefined} />;
}
