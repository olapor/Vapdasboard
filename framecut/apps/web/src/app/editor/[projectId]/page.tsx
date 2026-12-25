import type { Metadata } from 'next';
import { EditorScreen } from '@/features/editor/editor-screen';

export const metadata: Metadata = { title: 'Editor' };

export default async function EditorPage({ params }: PageProps<'/editor/[projectId]'>) {
  const { projectId } = await params;
  return <EditorScreen key={projectId} projectId={projectId} />;
}
