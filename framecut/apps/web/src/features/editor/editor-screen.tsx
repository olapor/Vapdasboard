'use client';

import { useEffect, useState } from 'react';
import { projectRepository } from '@/data';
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
  const [state, setState] = useState<ScreenState>({ status: 'loading' });

  useEffect(() => {
    let disposed = false;
    let session: EditorSession | undefined;
    projectRepository.load(projectId).then(
      (result) => {
        if (disposed) return;
        if (result.status === 'ok') {
          session = createEditorSession(projectRepository, result.document, result.revision);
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

  const toProjects = <ButtonLink href="/">Ir a Proyectos</ButtonLink>;
  const reload = <Button onClick={() => window.location.reload()}>Recargar</Button>;

  switch (state.status) {
    case 'loading':
      return (
        <main className="grid min-h-dvh place-items-center">
          <p role="status" className="text-muted">
            Abriendo proyecto…
          </p>
        </main>
      );
    case 'not-found':
      return (
        <Notice title="Este proyecto no está en este navegador" action={toProjects}>
          Puede que se haya eliminado, o que se creara en otro dispositivo. Los proyectos se guardan
          solo donde se crean.
        </Notice>
      );
    case 'invalid':
      return (
        <Notice title="No se puede abrir este proyecto" action={toProjects}>
          Sus datos están dañados. No se ha modificado nada.
        </Notice>
      );
    case 'newer-version':
      return (
        <Notice title="Este proyecto se guardó con una versión más nueva" action={reload}>
          Recarga la página para actualizar FRAMECUT y poder abrirlo.
        </Notice>
      );
    case 'error':
      return (
        <Notice title="No se puede acceder al almacenamiento" action={reload}>
          Este navegador no permite leer los proyectos guardados. Suele ocurrir en ventanas
          privadas.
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
