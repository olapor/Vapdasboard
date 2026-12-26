import { useState } from 'react';
import { useStore } from 'zustand';
import { projectDuration } from '@framecut/core';
import { useMessages } from '@/i18n';
import { Dialog } from '@/ui/dialog';
import { useDocument, useSession } from '../session/session-context';
import { ExportForm } from './export-form';
import type { ExportChoice } from './export-form';
import { ExportDone, ExportFailed, ExportRunning } from './export-status';

interface ExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Cerrarlo no detiene la exportación: sigue en la cabecera del editor. */
export function ExportDialog({ open, onOpenChange }: ExportDialogProps) {
  const t = useMessages();
  const session = useSession();
  const { exporter } = session;
  const state = useStore(exporter.store);
  const empty = useDocument(projectDuration) === 0;
  const [choice, setChoice] = useState<ExportChoice>({});

  const changeOpen = (next: boolean) => {
    onOpenChange(next);
    // Un vídeo sin guardar no se pierde por cerrar la ventana.
    const seen = state.status === 'failed' || (state.status === 'done' && state.delivery !== null);
    if (!next && seen) exporter.dismiss();
  };

  const content = () => {
    switch (state.status) {
      case 'running':
        return <ExportRunning state={state} onHide={() => changeOpen(false)} />;
      case 'done':
        return <ExportDone state={state} />;
      case 'failed':
        return <ExportFailed state={state} />;
      case 'idle':
        return empty ? (
          <p>{t.export.empty}</p>
        ) : (
          <ExportForm
            choice={choice}
            onChange={(change) => setChoice((current) => ({ ...current, ...change }))}
            onSubmit={(settings) =>
              void exporter.start(session.store.getState().edit.document, settings)
            }
          />
        );
    }
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen} title={t.export.titles[state.status]}>
      {content()}
    </Dialog>
  );
}
