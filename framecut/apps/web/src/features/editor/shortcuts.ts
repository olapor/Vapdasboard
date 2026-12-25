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
  label: string;
  combos: readonly KeyCombo[];
}

/** Fuente única: de aquí salen el comportamiento, los textos de ayuda y el diálogo de atajos. */
export const SHORTCUTS: readonly Shortcut[] = [
  { id: 'undo', label: 'Deshacer', combos: [{ key: 'z', mod: true }] },
  {
    id: 'redo',
    label: 'Rehacer',
    combos: [
      { key: 'z', mod: true, shift: true },
      { key: 'y', mod: true },
    ],
  },
  {
    id: 'toggle-media',
    label: 'Mostrar u ocultar Medios',
    combos: [{ key: 'Digit1', alt: true }],
  },
  {
    id: 'toggle-inspector',
    label: 'Mostrar u ocultar Inspector',
    combos: [{ key: 'Digit2', alt: true }],
  },
  {
    id: 'toggle-timeline',
    label: 'Mostrar u ocultar Timeline',
    combos: [{ key: 'Digit3', alt: true }],
  },
  { id: 'next-panel', label: 'Ir al panel siguiente', combos: [{ key: 'F6' }] },
  { id: 'previous-panel', label: 'Ir al panel anterior', combos: [{ key: 'F6', shift: true }] },
  { id: 'help', label: 'Ver atajos de teclado', combos: [{ key: 'F1' }] },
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

export function formatCombo(combo: KeyCombo, mac: boolean): string {
  const parts = [
    combo.mod && (mac ? '⌘' : 'Ctrl'),
    combo.alt && (mac ? '⌥' : 'Alt'),
    combo.shift && (mac ? '⇧' : 'Mayús'),
    combo.key.replace('Digit', '').toUpperCase(),
  ].filter(Boolean);
  return parts.join(mac ? ' ' : ' + ');
}

export function shortcutHint(id: ShortcutId, mac: boolean): string {
  const combo = SHORTCUTS.find((shortcut) => shortcut.id === id)?.combos[0];
  return combo ? formatCombo(combo, mac) : '';
}
