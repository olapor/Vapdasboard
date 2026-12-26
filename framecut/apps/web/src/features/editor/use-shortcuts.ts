import { useEffect, useEffectEvent, useRef } from 'react';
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
  trimToPlayhead,
} from './timeline/actions';
import { freezeFrame } from './timeline/freeze';
import {
  copySelected,
  cutSelected,
  duplicateSelected,
  pasteAtPlayhead,
} from './timeline/clipboard';
import { seekToNextMarker, toggleMarker } from './timeline/markers';
import { ZOOM_STEP } from './timeline/scale';
import { useWorkspace } from './workspace-store';
import type { ToggleablePanel } from './workspace-store';

const TEXT_ENTRY =
  'textarea, select, [contenteditable="true"], input:not([type="color"], [type="range"], [type="checkbox"], [type="radio"])';

/** Atajos con teclas que también mueven un deslizador o una opción. */
const ARROWS: ReadonlySet<ShortcutId> = new Set<ShortcutId>([
  'frame-back',
  'frame-forward',
  'second-back',
  'second-forward',
  'nudge-back',
  'nudge-forward',
  'go-start',
  'go-end',
]);

/** Si el control que tiene el foco ya da su propio significado a esa tecla. */
function controlUses(target: Element, id: ShortcutId): boolean {
  if (target.matches(`${TEXT_ENTRY}, [role="separator"]`)) return true;
  if (ARROWS.has(id) && target.matches('input[type="range"], input[type="radio"]')) return true;
  return id === 'play-pause' && target.matches('input:not([type="range"])');
}

/** Controles que el espacio activa. */
const PRESSABLE = 'button, summary, [role="button"], [role="tab"]';

const EDITING: ReadonlySet<ShortcutId> = new Set<ShortcutId>([
  'play-pause',
  'copy',
  'cut',
  'paste',
  'duplicate',
  'trim-start',
  'trim-end',
  'freeze',
  'split',
  'marker',
  'next-marker',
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
    if (EDITING.has(id) && target && controlUses(target, id)) return false;
    switch (id) {
      case 'play-pause':
        session.playback.toggle();
        return true;
      case 'undo':
      case 'redo':
        if (target?.matches(TEXT_ENTRY)) return false; // El campo tiene su propio historial de texto.
        session[id]();
        return true;
      case 'copy':
        // Con texto de la página seleccionado, copiar se refiere a él.
        return window.getSelection()?.isCollapsed !== false && copySelected(session);
      case 'cut':
        return cutSelected(session);
      case 'paste':
        return pasteAtPlayhead(session);
      case 'duplicate':
        duplicateSelected(session);
        return true; // Sin selección tampoco debe abrir los favoritos del navegador.
      case 'trim-start':
      case 'trim-end':
        trimToPlayhead(session, id === 'trim-start' ? 'start' : 'end');
        return true;
      case 'freeze':
        void freezeFrame(session);
        return true;
      case 'split':
        splitAtPlayhead(session);
        return true;
      case 'marker':
        toggleMarker(session);
        return true;
      case 'next-marker':
        seekToNextMarker(session);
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

  /** Dónde está el foco si se llegó a él con el puntero. */
  const pointerFocus = useRef<Element | null>(null);

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    const id = matchShortcut(event, isMac());
    if (!id || event.defaultPrevented) return;
    if (target?.closest('[role="dialog"], [role="menu"]')) {
      // Sin esto, el navegador desharía texto en el último campo editado, que queda detrás.
      if (!target.matches(TEXT_ENTRY) && (id === 'undo' || id === 'redo')) event.preventDefault();
      return;
    }
    if (event.key === ' ') {
      // Quien navega con teclado espera que el espacio pulse el botón. Tras un clic de ratón, en
      // cambio, el foco se queda en el clip o el botón sin que nadie lo haya pedido.
      if (target?.matches(PRESSABLE) && target !== pointerFocus.current) return;
      if (event.repeat) {
        event.preventDefault();
        return;
      }
    }
    if (run(id, target)) event.preventDefault();
  });

  const onKeyUp = useEffectEvent((event: KeyboardEvent) => {
    // Firefox pulsa el botón al soltar la tecla, aunque se haya anulado al bajarla.
    if (event.key === ' ' && event.target === pointerFocus.current) event.preventDefault();
  });

  useEffect(() => {
    const abort = new AbortController();
    const options = { signal: abort.signal, capture: true };
    let pointer = false;
    window.addEventListener('keydown', onKeyDown, { signal: abort.signal });
    window.addEventListener('keyup', onKeyUp, { signal: abort.signal });
    window.addEventListener('pointerdown', () => (pointer = true), options);
    window.addEventListener('keydown', () => (pointer = false), options);
    window.addEventListener(
      'click',
      (event) => {
        // `detail` es 0 cuando el clic lo provoca el teclado.
        if (event.detail > 0) pointerFocus.current = document.activeElement;
      },
      options,
    );
    window.addEventListener(
      'focusin',
      (event) => {
        pointerFocus.current = pointer && event.target instanceof Element ? event.target : null;
      },
      options,
    );
    return () => abort.abort();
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
