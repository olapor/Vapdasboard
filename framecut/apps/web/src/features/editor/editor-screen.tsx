'use client';

import { useEffect, useState } from 'react';
import { mediaStore, projectRepository } from '@/data';
import { restoreUnsaved } from '@/data/rescue';
import { useMessages } from '@/i18n';
import { resolveProjectId } from '@/pwa/offline-shell';
import { Button, ButtonLink } from '@/ui/button';
import { Notice } from '@/ui/notice';
import { Editor } from './editor';
import { createEditorSession } from './session/editor-session';
import type { EditorSession } from './session/editor-session';
import { SessionContext } from './session/session-context';

type ScreenState =
  | { status: 'loading' }
  | { status: 'not-found' }
  | { status: 'invalid' }
  | { status: 'newer-version' }
  | { status: 'error' }
  | { status: 'ready'; session: EditorSession };

export function EditorScreen({ projectId }: { projectId: string }) {
  const t = useMessages();
  const [state, setState] = useState<ScreenState>({ status: 'loading' });

  useEffect(() => {
    let disposed = false;
    let session: EditorSession | undefined;
    const load = async () => {
      await restoreUnsaved(projectRepository);
      return projectRepository.load(resolveProjectId(projectId));
    };
    load().then(
      (result) => {
        if (disposed) return;
        if (result.status === 'ok') {
          session = createEditorSession(
            projectRepository,
            mediaStore,
            result.document,
            result.revision,
          );
          setState({ status: 'ready', session });
        } else {
          setState({ status: result.status === 'unreadable' ? result.reason : 'not-found' });
        }
      },
      (error: unknown) => {
        console.error(error);
        if (!disposed) setState({ status: 'error' });
      },
    );
    return () => {
      disposed = true;
      session?.dispose();
    };
  }, [projectId]);

  const toProjects = <ButtonLink href="/">{t.goToProjects}</ButtonLink>;
  const reload = <Button onClick={() => window.location.reload()}>{t.reload}</Button>;

  switch (state.status) {
    case 'loading':
      return (
        <main className="grid min-h-dvh place-items-center">
          <p role="status" className="text-muted">
            {t.editor.opening}
          </p>
        </main>
      );
    case 'not-found':
      return (
        <Notice title={t.editor.missingTitle} action={toProjects}>
          {t.editor.missingBody}
        </Notice>
      );
    case 'invalid':
      return (
        <Notice title={t.editor.invalidTitle} action={toProjects}>
          {t.editor.invalidBody}
        </Notice>
      );
    case 'newer-version':
      return (
        <Notice title={t.editor.newerTitle} action={reload}>
          {t.editor.newerBody}
        </Notice>
      );
    case 'error':
      return (
        <Notice title={t.editor.storageTitle} action={reload}>
          {t.editor.storageBody}
        </Notice>
      );
    case 'ready':
      return (
        <SessionContext value={state.session}>
          <Editor />
        </SessionContext>
      );
  }
}
