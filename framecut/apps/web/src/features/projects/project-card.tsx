'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { CloudOff, Copy, Download, EllipsisVertical, PencilLine, Trash2 } from '@/ui/icons';
import type { ProjectSummary } from '@/data';
import { useLocale, useMessages } from '@/i18n';
import { IconButton } from '@/ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/ui/menu';
import { formatFrameRate } from './formats';
import { FrameShape } from './frame-shape';

interface ProjectCardProps {
  project: ProjectSummary;
  onRename: () => void;
  onDuplicate: () => void;
  onBackup: () => void;
  onDelete: () => void;
  /** Solo si el proyecto está en la nube. */
  onDetach?: (() => void) | undefined;
  cloud?: ReactNode;
}

export function ProjectCard({
  project,
  onRename,
  onDuplicate,
  onBackup,
  onDelete,
  onDetach,
  cloud,
}: ProjectCardProps) {
  const locale = useLocale();
  const t = useMessages();
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <li className="relative flex flex-col overflow-hidden rounded-box bg-panel transition hover:-translate-y-1 hover:bg-raised has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-edge">
      <FrameShape
        width={project.width}
        height={project.height}
        background={project.background}
        className="h-40 bg-well p-4"
      />
      <p className="flex justify-between bg-well px-4 pb-2 text-xs font-medium text-muted tabular-nums">
        <span>
          {project.width} × {project.height}
        </span>
        <span>{formatFrameRate(project.frameRate, locale)}</span>
      </p>
      <div className="flex items-start gap-2 py-3 pr-2 pl-4">
        <div className="min-w-0 grow">
          <h2 className="truncate text-base font-semibold">
            {/* El enlace cubre la tarjeta entera; el menú queda por encima. */}
            <Link
              href={`/editor/${project.id}`}
              className="outline-none after:absolute after:inset-0"
            >
              {project.name}
            </Link>
          </h2>
          <p className="text-muted">
            {t.projects.modified}{' '}
            <time dateTime={project.updatedAt}>
              {dateFormat.format(new Date(project.updatedAt))}
            </time>
          </p>
        </div>
        <Menu>
          <MenuTrigger asChild>
            <IconButton label={t.projects.options(project.name)} className="relative">
              <EllipsisVertical className="size-4" aria-hidden="true" />
            </IconButton>
          </MenuTrigger>
          <MenuContent>
            <MenuItem onSelect={onRename}>
              <PencilLine className="size-4" aria-hidden="true" /> {t.projects.rename}
            </MenuItem>
            <MenuItem onSelect={onDuplicate}>
              <Copy className="size-4" aria-hidden="true" /> {t.projects.duplicate}
            </MenuItem>
            <MenuItem onSelect={onBackup}>
              <Download className="size-4" aria-hidden="true" /> {t.backup.save}
            </MenuItem>
            {onDetach && (
              <MenuItem onSelect={onDetach}>
                <CloudOff className="size-4" aria-hidden="true" /> {t.cloud.remove}
              </MenuItem>
            )}
            <MenuSeparator />
            <MenuItem danger onSelect={onDelete}>
              <Trash2 className="size-4" aria-hidden="true" /> {t.projects.remove}
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
      {cloud}
    </li>
  );
}
