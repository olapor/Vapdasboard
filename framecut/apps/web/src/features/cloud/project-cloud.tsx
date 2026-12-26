'use client';

import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import type { CloudController } from './cloud-controller';
import { StatusLabel } from './status-label';
import { useCloudStatus } from './use-cloud';

interface ProjectCloudProps {
  controller: CloudController;
  projectId: string;
  onPull: () => void;
  onKeepBoth: () => void;
}

/** Pie de la tarjeta de un proyecto: cómo está en la nube y qué se puede hacer. */
export function ProjectCloud({ controller, projectId, onPull, onKeepBoth }: ProjectCloudProps) {
  const t = useMessages().cloud;
  const status = useCloudStatus(controller, projectId);
  if (!status) return null;
  const action = {
    local: { label: t.upload, run: () => void controller.upload(projectId) },
    newer: { label: t.pull, run: onPull },
    conflict: { label: t.keepBoth, run: onKeepBoth },
    error: { label: t.retry, run: () => void controller.push(projectId, { create: true }) },
  }[status.kind as string];
  return (
    <div className="relative mt-auto flex flex-col items-start gap-2 border-t border-line px-4 py-3">
      {status.kind !== 'local' && (
        <div aria-live="polite" className="max-w-full text-muted">
          <StatusLabel status={status} />
        </div>
      )}
      {action && (
        <Button variant="secondary" onClick={action.run}>
          {action.label}
        </Button>
      )}
    </div>
  );
}
