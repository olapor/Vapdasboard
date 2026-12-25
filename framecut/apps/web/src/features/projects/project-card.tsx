'use client';

import Link from 'next/link';
import { Copy, EllipsisVertical, PencilLine, Trash2 } from 'lucide-react';
import type { ProjectSummary } from '@/data';
import { IconButton } from '@/ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/ui/menu';
import { formatFrameRate } from './formats';
import { FrameShape } from './frame-shape';

const dateFormat = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' });

interface ProjectCardProps {
  project: ProjectSummary;
  onRename: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export function ProjectCard({ project, onRename, onDuplicate, onDelete }: ProjectCardProps) {
  return (
    <li className="relative flex flex-col overflow-hidden rounded-box bg-panel transition-colors hover:bg-raised has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-edge">
      <FrameShape
        width={project.width}
        height={project.height}
        background={project.background}
        className="h-40 bg-well p-4"
      />
      <p className="flex justify-between bg-well px-4 pb-2 text-xs font-medium text-edge tabular-nums">
        <span>
          {project.width} × {project.height}
        </span>
        <span>{formatFrameRate(project.frameRate)}</span>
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
            Modificado el{' '}
            <time dateTime={project.updatedAt}>
              {dateFormat.format(new Date(project.updatedAt))}
            </time>
          </p>
        </div>
        <Menu>
          <MenuTrigger asChild>
            <IconButton label={`Opciones de ${project.name}`} className="relative">
              <EllipsisVertical className="size-4" aria-hidden="true" />
            </IconButton>
          </MenuTrigger>
          <MenuContent>
            <MenuItem onSelect={onRename}>
              <PencilLine className="size-4" aria-hidden="true" /> Cambiar nombre
            </MenuItem>
            <MenuItem onSelect={onDuplicate}>
              <Copy className="size-4" aria-hidden="true" /> Duplicar
            </MenuItem>
            <MenuSeparator />
            <MenuItem danger onSelect={onDelete}>
              <Trash2 className="size-4" aria-hidden="true" /> Eliminar
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
    </li>
  );
}
