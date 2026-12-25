import Link from 'next/link';
import { Keyboard, LayoutPanelLeft, Redo2, Undo2 } from 'lucide-react';
import { MAX_NAME_LENGTH, projectNameSchema } from '@framecut/core';
import { CommitInput } from '@/ui/commit-input';
import { IconButton } from '@/ui/icon-button';
import { LogoMark } from '@/ui/logo';
import { Menu, MenuCheckItem, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/ui/menu';
import { isMac } from './platform';
import type { SaveStatus } from './session/autosaver';
import { useDocument, useEditor, useSession } from './session/session-context';
import { shortcutHint } from './shortcuts';
import { useWorkspace } from './workspace-store';
import type { ToggleablePanel } from './workspace-store';

const SAVE_LABELS: Record<SaveStatus, string> = {
  saved: 'Guardado',
  pending: 'Guardando…',
  saving: 'Guardando…',
  error: 'Sin guardar',
  conflict: 'Sin guardar',
};

const PANELS: { id: ToggleablePanel; label: string }[] = [
  { id: 'media', label: 'Medios' },
  { id: 'inspector', label: 'Inspector' },
  { id: 'timeline', label: 'Timeline' },
];

interface EditorHeaderProps {
  desktop: boolean;
  onOpenHelp: () => void;
}

export function EditorHeader({ desktop, onOpenHelp }: EditorHeaderProps) {
  const saveStatus = useEditor((state) => state.saveStatus);
  return (
    <header className="flex h-12 shrink-0 items-center gap-1 bg-stage px-2 pointer-coarse:h-14">
      <Link
        href="/"
        aria-label="Volver a Proyectos"
        className="grid size-9 shrink-0 place-items-center rounded-ctl hover:bg-hover pointer-coarse:size-11"
      >
        <LogoMark />
      </Link>
      <ProjectName />
      <span role="status" className="shrink-0 px-2 text-xs text-muted">
        {SAVE_LABELS[saveStatus]}
      </span>
      <div className="ml-auto flex shrink-0 items-center gap-1">
        <HistoryButtons />
        {desktop && <PanelsMenu />}
        <IconButton
          label="Atajos de teclado"
          hint={shortcutHint('help', isMac())}
          onClick={onOpenHelp}
          // Sin teclado físico no aportan nada, y en un teléfono falta sitio.
          className="max-sm:hidden"
        >
          <Keyboard className="size-4" aria-hidden="true" />
        </IconButton>
      </div>
    </header>
  );
}

function ProjectName() {
  const session = useSession();
  const name = useDocument((document) => document.name);
  return (
    <div className="max-w-96 min-w-0">
      <h1 className="sr-only">{name}</h1>
      <CommitInput
        aria-label="Nombre del proyecto"
        value={name}
        maxLength={MAX_NAME_LENGTH}
        autoComplete="off"
        className="field-sizing-content h-8 max-w-full min-w-24 truncate rounded-ctl border border-transparent bg-transparent px-2 font-semibold hover:border-control focus:border-control focus:bg-well pointer-coarse:h-11 pointer-coarse:text-base"
        onCommit={(value) => {
          const parsed = projectNameSchema.safeParse(value);
          if (!parsed.success) return 'El nombre no puede quedar vacío.';
          session.execute({ type: 'project.rename', payload: { name: parsed.data } });
          return undefined;
        }}
      />
    </div>
  );
}

function HistoryButtons() {
  const session = useSession();
  const undoLabel = useEditor((state) => state.edit.past.at(-1)?.label);
  const redoLabel = useEditor((state) => state.edit.future[0]?.label);
  return (
    <>
      <IconButton
        label={undoLabel ? `Deshacer: ${undoLabel}` : 'Deshacer'}
        hint={shortcutHint('undo', isMac())}
        aria-disabled={!undoLabel}
        onClick={session.undo}
      >
        <Undo2 className="size-4" aria-hidden="true" />
      </IconButton>
      <IconButton
        label={redoLabel ? `Rehacer: ${redoLabel}` : 'Rehacer'}
        hint={shortcutHint('redo', isMac())}
        aria-disabled={!redoLabel}
        onClick={session.redo}
      >
        <Redo2 className="size-4" aria-hidden="true" />
      </IconButton>
    </>
  );
}

function PanelsMenu() {
  const { visible, toggle, reset } = useWorkspace();
  return (
    <Menu>
      <MenuTrigger asChild>
        <IconButton label="Paneles">
          <LayoutPanelLeft className="size-4" aria-hidden="true" />
        </IconButton>
      </MenuTrigger>
      <MenuContent>
        {PANELS.map((panel) => (
          <MenuCheckItem
            key={panel.id}
            checked={visible[panel.id]}
            onCheckedChange={() => toggle(panel.id)}
            hint={shortcutHint(`toggle-${panel.id}`, isMac())}
          >
            {panel.label}
          </MenuCheckItem>
        ))}
        <MenuSeparator />
        <MenuItem onSelect={reset}>
          <span className="size-4" /> Restablecer distribución
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
