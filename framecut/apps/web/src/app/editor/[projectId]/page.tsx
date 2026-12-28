import type { Metadata } from 'next';
import { getMessages } from '@/i18n/server';
import { AccountGate } from '@/features/account/account-gate';
import { EditorScreen } from '@/features/editor/editor-screen';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).editor.title };
}

export default async function EditorPage({ params }: PageProps<'/editor/[projectId]'>) {
  const { projectId } = await params;
  return (
    <AccountGate destination={`/editor/${projectId}`} once>
      <EditorScreen key={projectId} projectId={projectId} />
    </AccountGate>
  );
}
