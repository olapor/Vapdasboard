import { useEffect, useEffectEvent } from 'react';
import { isMac } from './platform';
import { useSession } from './session/session-context';
import { matchShortcut } from './shortcuts';
import type { ShortcutId } from './shortcuts';
import {
  nudgeSelected,
  removeSelected,
  seekToEnd,
  selectAllClips,
  selectedClipIds,
  splitAtPlayhead,
  stepPlayhead,
  stepPlayheadSeconds,
} from './timeline/actions';
import { ZOOM_STEP } from './timeline/scale';
import { useWorkspace } from './workspace-store';
import type { ToggleablePanel } from './workspace-store';

const TEXT_ENTRY =
  'textarea, select, [contenteditable="true"], input:not([type="color"], [type="range"], [type="checkbox"], [type="radio"])';

/** Controles que ya dan su propio significado a flechas, Inicio, Fin, Supr o Escape. */
const KEYBOARD_CONTROL = 'input, textarea, select, [contenteditable="true"], [role="separator"]';

const EDITING: ReadonlySet<ShortcutId> = new Set<ShortcutId>([
  'split',
  'remove',
  'ripple-remove',
  'select-all',
  'deselect',
  'frame-back',
  'frame-forward',
  'second-back',
  'second-forward',
  'nudge-back',
  'nudge-forward',
  'go-start',
  'go-end',
  'zoom-in',
  'zoom-out',
]);

interface UseShortcutsOptions {
  desktop: boolean;
  openHelp: () => void;
}

export function useShortcuts({ desktop, openHelp }: UseShortcutsOptions) {
  const session = useSession();

  const toggle = (panel: ToggleablePanel) => {
    // Los paneles solo se ocultan en escritorio; en otros tamaños se cambia de pestaña.
    if (!desktop) return false;
    if (document.activeElement?.closest(`[data-editor-panel="${panel}"]`)) focusPanel('monitor');
    useWorkspace.getState().toggle(panel);
    return true;
  };

  /** Devuelve `false` si no hay nada que hacer, para no anular el atajo del navegador. */
  const run = (id: ShortcutId, target: Element | null): boolean => {
    if (EDITING.has(id) && target?.matches(KEYBOARD_CONTROL)) return false;
    switch (id) {
      case 'undo':
      case 'redo':
        if (target?.matches(TEXT_ENTRY)) return false; // El campo tiene su propio historial de texto.
        session[id]();
        return true;
      case 'split':
        splitAtPlayhead(session);
        return true;
      case 'remove':
      case 'ripple-remove':
        removeSelected(session, id === 'ripple-remove');
        return true;
      case 'select-all':
        selectAllClips(session);
        return true;
      case 'deselect':
        session.select(null);
        return true;
      case 'frame-back':
      case 'frame-forward':
        stepPlayhead(session, id === 'frame-forward' ? 1 : -1);
        return true;
      case 'second-back':
      case 'second-forward':
        stepPlayheadSeconds(session, id === 'second-forward' ? 1 : -1);
        return true;
      case 'nudge-back':
      case 'nudge-forward':
        if (selectedClipIds(session).length === 0) return false;
        nudgeSelected(session, id === 'nudge-forward' ? 1 : -1);
        return true;
      case 'go-start':
        session.seek(0);
        return true;
      case 'go-end':
        seekToEnd(session);
        return true;
      case 'zoom-in':
      case 'zoom-out': {
        const factor = id === 'zoom-in' ? ZOOM_STEP : 1 / ZOOM_STEP;
        session.setZoom(session.store.getState().zoom * factor);
        return true;
      }
      case 'toggle-media':
        return toggle('media');
      case 'toggle-inspector':
        return toggle('inspector');
      case 'toggle-timeline':
        return toggle('timeline');
      case 'next-panel':
        cyclePanels(1);
        return true;
      case 'previous-panel':
        cyclePanels(-1);
        return true;
      case 'help':
        openHelp();
        return true;
    }
  };

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    const id = matchShortcut(event, isMac());
    if (!id || event.defaultPrevented) return;
    if (target?.closest('[role="dialog"], [role="menu"]')) {
      // Sin esto, el navegador desharía texto en el último campo editado, que queda detrás.
      if (!target.matches(TEXT_ENTRY) && (id === 'undo' || id === 'redo')) event.preventDefault();
      return;
    }
    if (run(id, target)) event.preventDefault();
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
}

function focusPanel(id: string) {
  document.querySelector<HTMLElement>(`[data-editor-panel="${id}"]`)?.focus();
}

function cyclePanels(step: 1 | -1) {
  const panels = [...document.querySelectorAll<HTMLElement>('[data-editor-panel]')];
  const current = panels.findIndex((panel) => panel.contains(document.activeElement));
  const next = current === -1 ? (step === 1 ? 0 : -1) : (current + step) % panels.length;
  panels.at(next)?.focus();
}
