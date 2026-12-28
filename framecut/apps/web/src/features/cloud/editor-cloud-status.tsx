'use client';

import { useEffect } from 'react';
import { useDocument, useEditor } from '@/features/editor/session/session-context';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';
import type { CloudController } from './cloud-controller';
import { describeStatus, isProblem, StatusIcon } from './status-label';
import { useCloud, useCloudStatus } from './use-cloud';

/** Bastante para no subir cada gesto, y poco para que esté al llegar a otro dispositivo. */
const IDLE_MS = 8000;

/** En la cabecera del editor. No aparece si el proyecto no está en la nube. */
export function EditorCloudStatus() {
  const controller = useCloud();
  return controller ? <Status controller={controller} /> : null;
}

function Status({ controller }: { controller: CloudController }) {
  const t = useMessages().cloud;
  const projectId = useDocument((document) => document.id);
  const document = useEditor((state) => state.edit.document);
  const saved = useEditor((state) => state.saveStatus === 'saved');
  const status = useCloudStatus(controller, projectId);
  const linked = status !== undefined && status.kind !== 'local';

  useEffect(() => void controller.refresh([projectId]), [controller, projectId]);
  useEffect(() => {
    if (!linked || !saved) return;
    const timer = setTimeout(() => void controller.push(projectId), IDLE_MS);
    return () => clearTimeout(timer);
  }, [controller, projectId, document, linked, saved]);

  if (!linked) return null;
  const text = describeStatus(status, t);
  return (
    <span
      title={text}
      className={cx(
        'flex min-w-0 items-start gap-1.5 text-xs text-muted',
        isProblem(status) && 'text-danger',
      )}
    >
      <StatusIcon status={status} />
      <span className="truncate max-md:sr-only">{text}</span>
    </span>
  );
}
