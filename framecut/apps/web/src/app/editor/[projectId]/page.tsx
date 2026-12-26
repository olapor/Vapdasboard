import type { Metadata } from 'next';
import { getMessages } from '@/i18n/server';
import { EditorScreen } from '@/features/editor/editor-screen';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).editor.title };
}

export default async function EditorPage({ params }: PageProps<'/editor/[projectId]'>) {
  const { projectId } = await params;
  return <EditorScreen key={projectId} projectId={projectId} />;
}
