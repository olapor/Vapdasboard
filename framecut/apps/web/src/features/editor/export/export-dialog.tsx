import { useState } from 'react';
import { useStore } from 'zustand';
import { projectDuration } from '@framecut/core';
import { hasGraphicsCard } from '@framecut/engine';
import { useMessages } from '@/i18n';
import { Dialog } from '@/ui/dialog';
import { Segmented } from '@/ui/segmented';
import { useDocument, useSession } from '../session/session-context';
import { ExportForm } from './export-form';
import type { ExportChoice } from './export-form';
import type { ExportFormat } from './destination';
import type { ExportJob } from './export.worker';
import { GifForm } from './gif-form';
import type { GifChoice } from './gif-form';
import { ExportDone, ExportFailed, ExportRunning } from './export-status';

/** Se mira al abrir la ventana: cambiarlo exige reiniciar el navegador. */
function GraphicsNote() {
  const t = useMessages();
  const [found] = useState(hasGraphicsCard);
  return found ? null : (
    <p className="rounded-ctl bg-raised px-3 py-2.5">{t.export.noGraphicsCard}</p>
  );
}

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
  const [format, setFormat] = useState<ExportFormat>('mp4');
  const [choice, setChoice] = useState<ExportChoice>({});
  const [gif, setGif] = useState<GifChoice>({});
  const start = (job: ExportJob) =>
    void exporter.start(session.store.getState().edit.document, job);

  const changeOpen = (next: boolean) => {
    onOpenChange(next);
    // Un vídeo sin guardar no se pierde por cerrar la ventana.
    const seen = state.status === 'failed' || (state.status === 'done' && state.delivery !== null);
    if (!next && seen) exporter.dismiss();
  };

  const title = () => {
    const isGif = 'format' in state ? state.format === 'gif' : format === 'gif';
    if (isGif) return t.export.gif[state.status];
    return t.export.titles[state.status];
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
          <div className="flex flex-col gap-4">
            <Segmented
              label={t.export.format}
              value={format}
              options={[
                { value: 'mp4', label: t.export.formats.mp4 },
                { value: 'gif', label: t.export.formats.gif },
              ]}
              onChange={setFormat}
            />
            <GraphicsNote />
            {format === 'gif' ? (
              <GifForm
                choice={gif}
                onChange={(change) => setGif((current) => ({ ...current, ...change }))}
                onSubmit={(settings) => start({ format, settings })}
              />
            ) : (
              <ExportForm
                choice={choice}
                onChange={(change) => setChoice((current) => ({ ...current, ...change }))}
                onSubmit={(settings) => start({ format, settings })}
              />
            )}
          </div>
        );
    }
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen} title={title()}>
      {content()}
    </Dialog>
  );
}
