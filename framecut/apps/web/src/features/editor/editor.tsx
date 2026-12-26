'use client';

import { useEffect, useState } from 'react';
import { useMediaQuery } from '@/ui/use-media-query';
import { EditorHeader } from './editor-header';
import { ExportDialog } from './export/export-dialog';
import { addFiles } from './media/add-files';
import { useFileDrop } from './media/use-file-drop';
import { DesktopLayout, PhoneLayout, TabletLayout } from './layouts';
import { RecordDialog } from './record/record-dialog';
import { SaveProblem } from './save-problem';
import { useDocument, useSession } from './session/session-context';
import { ShortcutsDialog } from './shortcuts-dialog';
import { useShortcuts } from './use-shortcuts';

export function Editor() {
  const [helpOpen, setHelpOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const desktop = useMediaQuery('(min-width: 1024px)');
  // Un teléfono en horizontal supera los 640 px de ancho, pero no tiene alto para tres paneles.
  const tablet = useMediaQuery('(min-width: 640px) and (min-height: 500px)');
  const name = useDocument((document) => document.name);

  const session = useSession();
  const dragging = useFileDrop((files) => addFiles(session, files));

  useShortcuts({ desktop, openHelp: () => setHelpOpen(true) });
  useEffect(() => {
    document.title = `${name} · FRAMECUT`;
  }, [name]);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-well">
      <EditorHeader
        desktop={desktop}
        onOpenHelp={() => setHelpOpen(true)}
        onOpenExport={() => setExportOpen(true)}
      />
      <SaveProblem />
      <main className="min-h-0 grow">
        {desktop ? (
          <DesktopLayout dragging={dragging} />
        ) : tablet ? (
          <TabletLayout dragging={dragging} />
        ) : (
          <PhoneLayout dragging={dragging} />
        )}
      </main>
      <ShortcutsDialog open={helpOpen} onOpenChange={setHelpOpen} />
      <RecordDialog />
      <ExportDialog open={exportOpen} onOpenChange={setExportOpen} />
    </div>
  );
}
