import type { Metadata } from 'next';
import { getMessages } from '@/i18n/server';
import { AccountGate } from '@/features/account/account-gate';
import { ProjectsScreen } from '@/features/projects/projects-screen';

export async function generateMetadata(): Promise<Metadata> {
  // La plantilla del layout raíz no se aplica a la página de su mismo nivel.
  return { title: { absolute: `${(await getMessages()).projects.title} · FRAMECUT` } };
}

export default function ProjectsPage() {
  return (
    <AccountGate destination="/automatizar">
      <ProjectsScreen />
    </AccountGate>
  );
}
