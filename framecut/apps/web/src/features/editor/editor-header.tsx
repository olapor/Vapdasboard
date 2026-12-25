import Link from 'next/link';
import { Keyboard, LayoutPanelLeft, Redo2, Undo2 } from 'lucide-react';
import { MAX_NAME_LENGTH, projectNameSchema } from '@framecut/core';
import { useMessages } from '@/i18n';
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

const SAVE_LABELS = {
  saved: 'saved',
  pending: 'saving',
  saving: 'saving',
  error: 'unsaved',
  conflict: 'unsaved',
} as const satisfies Record<SaveStatus, string>;

const PANELS: readonly ToggleablePanel[] = ['media', 'inspector', 'timeline'];

interface EditorHeaderProps {
  desktop: boolean;
  onOpenHelp: () => void;
}

export function EditorHeader({ desktop, onOpenHelp }: EditorHeaderProps) {
  const t = useMessages();
  const saveStatus = useEditor((state) => state.saveStatus);
  return (
    <header className="flex h-12 shrink-0 items-center gap-1 bg-stage px-2 pointer-coarse:h-14">
      <Link
        href="/"
        aria-label={t.editor.backToProjects}
        className="grid size-9 shrink-0 place-items-center rounded-ctl hover:bg-hover pointer-coarse:size-11"
      >
        <LogoMark />
      </Link>
      <ProjectName />
      <span role="status" className="shrink-0 px-2 text-xs text-muted">
        {t.editor.save[SAVE_LABELS[saveStatus]]}
      </span>
      <div className="ml-auto flex shrink-0 items-center gap-1">
        <HistoryButtons />
        {desktop && <PanelsMenu />}
        <IconButton
          label={t.shortcuts.title}
          hint={shortcutHint('help', isMac(), t.shortcuts.shiftKey)}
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
  const t = useMessages();
  const session = useSession();
  const name = useDocument((document) => document.name);
  return (
    <div className="max-w-96 min-w-0">
      <h1 className="sr-only">{name}</h1>
      <CommitInput
        aria-label={t.editor.projectName}
        value={name}
        maxLength={MAX_NAME_LENGTH}
        autoComplete="off"
        className="field-sizing-content h-8 max-w-full min-w-24 truncate rounded-ctl border border-transparent bg-transparent px-2 font-semibold hover:border-control focus:border-control focus:bg-well pointer-coarse:h-11 pointer-coarse:text-base"
        onCommit={(value) => {
          const parsed = projectNameSchema.safeParse(value);
          if (!parsed.success) return t.nameRequired;
          session.execute({ type: 'project.rename', payload: { name: parsed.data } });
          return undefined;
        }}
      />
    </div>
  );
}

function HistoryButtons() {
  const t = useMessages();
  const session = useSession();
  const undoType = useEditor((state) => state.edit.past.at(-1)?.type);
  const redoType = useEditor((state) => state.edit.future[0]?.type);
  return (
    <>
      <IconButton
        label={
          undoType
            ? t.editor.historyAction(t.editor.undo, t.editor.commands[undoType])
            : t.editor.undo
        }
        hint={shortcutHint('undo', isMac(), t.shortcuts.shiftKey)}
        aria-disabled={!undoType}
        onClick={session.undo}
      >
        <Undo2 className="size-4" aria-hidden="true" />
      </IconButton>
      <IconButton
        label={
          redoType
            ? t.editor.historyAction(t.editor.redo, t.editor.commands[redoType])
            : t.editor.redo
        }
        hint={shortcutHint('redo', isMac(), t.shortcuts.shiftKey)}
        aria-disabled={!redoType}
        onClick={session.redo}
      >
        <Redo2 className="size-4" aria-hidden="true" />
      </IconButton>
    </>
  );
}

function PanelsMenu() {
  const t = useMessages();
  const { visible, toggle, reset } = useWorkspace();
  return (
    <Menu>
      <MenuTrigger asChild>
        <IconButton label={t.editor.panels}>
          <LayoutPanelLeft className="size-4" aria-hidden="true" />
        </IconButton>
      </MenuTrigger>
      <MenuContent>
        {PANELS.map((panel) => (
          <MenuCheckItem
            key={panel}
            checked={visible[panel]}
            onCheckedChange={() => toggle(panel)}
            hint={shortcutHint(`toggle-${panel}`, isMac(), t.shortcuts.shiftKey)}
          >
            {t[panel].title}
          </MenuCheckItem>
        ))}
        <MenuSeparator />
        <MenuItem onSelect={reset}>
          <span className="size-4" /> {t.editor.resetLayout}
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
