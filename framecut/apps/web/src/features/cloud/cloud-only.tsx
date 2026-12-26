'use client';

import { useStore } from 'zustand';
import { CloudDownload } from 'lucide-react';
import { FrameShape } from '@/features/projects/frame-shape';
import { useLocale, useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import type { CloudController } from './cloud-controller';
import { StatusLabel } from './status-label';

interface CloudOnlyProps {
  controller: CloudController;
  localIds: readonly string[];
  onOpen: (projectId: string) => void;
}

/** Proyectos de la cuenta que no están en este dispositivo. */
export function CloudOnly({ controller, localIds, onOpen }: CloudOnlyProps) {
  const t = useMessages();
  const locale = useLocale();
  const { remote = [], statuses } = useStore(controller.store);
  const projects = remote.filter(({ id }) => !localIds.includes(id));
  if (projects.length === 0) return null;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <section className="mt-10">
      <h2 className="mb-4 text-xl font-semibold font-wide">{t.cloud.onlyTitle}</h2>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {projects.map((project) => {
          const status = statuses[project.id];
          const busy = status?.kind === 'working';
          return (
            <li key={project.id} className="flex flex-col overflow-hidden rounded-box bg-panel">
              <FrameShape
                width={project.width}
                height={project.height}
                background={project.background}
                className="h-28 bg-well p-4"
              />
              <div className="flex grow flex-col items-start gap-3 px-4 py-3">
                <div className="max-w-full">
                  <h3 className="truncate text-base font-semibold">{project.name}</h3>
                  <p className="text-muted">
                    {t.projects.modified} {date.format(new Date(project.updatedAt))}
                  </p>
                </div>
                {(busy || status?.kind === 'error') && (
                  <div aria-live="polite">
                    <StatusLabel status={status} />
                  </div>
                )}
                <Button
                  variant="secondary"
                  className="mt-auto"
                  disabled={busy}
                  aria-label={t.cloud.openHereNamed(project.name)}
                  onClick={() => onOpen(project.id)}
                >
                  <CloudDownload className="size-4" aria-hidden="true" /> {t.cloud.openHere}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
