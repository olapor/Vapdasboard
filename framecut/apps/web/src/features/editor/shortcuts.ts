export type ShortcutId =
  | 'undo'
  | 'redo'
  | 'toggle-media'
  | 'toggle-inspector'
  | 'toggle-timeline'
  | 'next-panel'
  | 'previous-panel'
  | 'help';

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
  { id: 'undo', combos: [{ key: 'z', mod: true }] },
  {
    id: 'redo',
    combos: [
      { key: 'z', mod: true, shift: true },
      { key: 'y', mod: true },
    ],
  },
  {
    id: 'toggle-media',
    combos: [{ key: 'Digit1', alt: true }],
  },
  {
    id: 'toggle-inspector',
    combos: [{ key: 'Digit2', alt: true }],
  },
  {
    id: 'toggle-timeline',
    combos: [{ key: 'Digit3', alt: true }],
  },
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

export function formatCombo(combo: KeyCombo, mac: boolean, shiftKey: string): string {
  const parts = [
    combo.mod && (mac ? '⌘' : 'Ctrl'),
    combo.alt && (mac ? '⌥' : 'Alt'),
    combo.shift && (mac ? '⇧' : shiftKey),
    combo.key.replace('Digit', '').toUpperCase(),
  ].filter(Boolean);
  return parts.join(mac ? ' ' : ' + ');
}

export function shortcutHint(id: ShortcutId, mac: boolean, shiftKey: string): string {
  const combo = SHORTCUTS.find((shortcut) => shortcut.id === id)?.combos[0];
  return combo ? formatCombo(combo, mac, shiftKey) : '';
}
