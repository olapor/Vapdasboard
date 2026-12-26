import type { Messages } from '@/i18n/es';

export type ShortcutId = keyof Messages['shortcuts']['labels'];

interface KeyCombo {
  /** `event.code` para dígitos (independiente de la distribución) o `event.key` para el resto. */
  key: string;
  mod?: true;
  shift?: true;
  alt?: true;
}

export interface Shortcut {
  id: ShortcutId;
  combos: readonly KeyCombo[];
}

/** Fuente única: de aquí salen el comportamiento, las ayudas emergentes y el diálogo de atajos. */
export const SHORTCUTS: readonly Shortcut[] = [
  { id: 'play-pause', combos: [{ key: ' ' }, { key: 'k' }] },
  { id: 'undo', combos: [{ key: 'z', mod: true }] },
  {
    id: 'redo',
    combos: [
      { key: 'z', mod: true, shift: true },
      { key: 'y', mod: true },
    ],
  },
  { id: 'copy', combos: [{ key: 'c', mod: true }] },
  { id: 'cut', combos: [{ key: 'x', mod: true }] },
  { id: 'paste', combos: [{ key: 'v', mod: true }] },
  { id: 'duplicate', combos: [{ key: 'd', mod: true }] },
  { id: 'split', combos: [{ key: 'k', mod: true }] },
  { id: 'trim-start', combos: [{ key: 'q' }] },
  { id: 'trim-end', combos: [{ key: 'w' }] },
  { id: 'freeze', combos: [{ key: 'f', shift: true }] },
  { id: 'marker', combos: [{ key: 'm' }] },
  { id: 'next-marker', combos: [{ key: 'm', shift: true }] },
  { id: 'remove', combos: [{ key: 'Delete' }, { key: 'Backspace' }] },
  {
    id: 'ripple-remove',
    combos: [
      { key: 'Delete', shift: true },
      { key: 'Backspace', shift: true },
    ],
  },
  { id: 'select-all', combos: [{ key: 'a', mod: true }] },
  { id: 'deselect', combos: [{ key: 'Escape' }] },
  { id: 'frame-back', combos: [{ key: 'ArrowLeft' }] },
  { id: 'frame-forward', combos: [{ key: 'ArrowRight' }] },
  { id: 'second-back', combos: [{ key: 'ArrowLeft', shift: true }] },
  { id: 'second-forward', combos: [{ key: 'ArrowRight', shift: true }] },
  { id: 'nudge-back', combos: [{ key: 'ArrowLeft', mod: true }] },
  { id: 'nudge-forward', combos: [{ key: 'ArrowRight', mod: true }] },
  { id: 'go-start', combos: [{ key: 'Home' }] },
  { id: 'go-end', combos: [{ key: 'End' }] },
  {
    id: 'zoom-in',
    combos: [{ key: '+' }, { key: '+', shift: true }, { key: '=' }],
  },
  { id: 'zoom-out', combos: [{ key: '-' }] },
  { id: 'toggle-media', combos: [{ key: 'Digit1', alt: true }] },
  { id: 'toggle-inspector', combos: [{ key: 'Digit2', alt: true }] },
  { id: 'toggle-timeline', combos: [{ key: 'Digit3', alt: true }] },
  { id: 'next-panel', combos: [{ key: 'F6' }] },
  { id: 'previous-panel', combos: [{ key: 'F6', shift: true }] },
  { id: 'help', combos: [{ key: 'F1' }] },
];

type KeyInput = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>;

export function matchShortcut(event: KeyInput, mac: boolean): ShortcutId | undefined {
  const mod = mac ? event.metaKey : event.ctrlKey;
  const foreignMod = mac ? event.ctrlKey : event.metaKey;
  if (foreignMod) return undefined;
  return SHORTCUTS.find(({ combos }) =>
    combos.some(
      (combo) =>
        (combo.key === event.code || combo.key.toLowerCase() === event.key.toLowerCase()) &&
        mod === (combo.mod ?? false) &&
        event.shiftKey === (combo.shift ?? false) &&
        event.altKey === (combo.alt ?? false),
    ),
  )?.id;
}

type KeyNames = Pick<Messages['shortcuts'], 'shiftKey' | 'keys'>;

const SYMBOLS: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc' };

export function formatCombo(combo: KeyCombo, mac: boolean, names: KeyNames): string {
  const key = SYMBOLS[combo.key] ?? names.keys[combo.key] ?? combo.key.replace('Digit', '');
  const parts = [
    combo.mod && (mac ? '⌘' : 'Ctrl'),
    combo.alt && (mac ? '⌥' : 'Alt'),
    combo.shift && (mac ? '⇧' : names.shiftKey),
    key.length === 1 ? key.toUpperCase() : key,
  ].filter(Boolean);
  return parts.join(mac ? ' ' : ' + ');
}

export function shortcutHint(id: ShortcutId, mac: boolean, names: KeyNames): string {
  const combo = SHORTCUTS.find((shortcut) => shortcut.id === id)?.combos[0];
  return combo ? formatCombo(combo, mac, names) : '';
}
