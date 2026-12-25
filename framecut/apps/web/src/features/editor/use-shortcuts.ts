import { useEffect, useEffectEvent } from 'react';
import { isMac } from './platform';
import { useSession } from './session/session-context';
import { matchShortcut } from './shortcuts';
import type { ShortcutId } from './shortcuts';
import { useWorkspace } from './workspace-store';
import type { ToggleablePanel } from './workspace-store';

const TEXT_ENTRY =
  'textarea, select, [contenteditable="true"], input:not([type="color"], [type="range"], [type="checkbox"], [type="radio"])';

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
  const run = (id: ShortcutId, typing: boolean): boolean => {
    switch (id) {
      case 'undo':
      case 'redo':
        if (typing) return false; // El campo tiene su propio historial de texto.
        session[id]();
        return true;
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
    const typing = target?.matches(TEXT_ENTRY) ?? false;
    if (target?.closest('[role="dialog"], [role="menu"]')) {
      // Sin esto, el navegador desharía texto en el último campo editado, que queda detrás.
      if (!typing && (id === 'undo' || id === 'redo')) event.preventDefault();
      return;
    }
    if (run(id, typing)) event.preventDefault();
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
