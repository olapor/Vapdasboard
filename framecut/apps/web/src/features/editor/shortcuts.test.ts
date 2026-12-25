import { describe, expect, it } from 'vitest';
import { formatCombo, matchShortcut, SHORTCUTS } from './shortcuts';

const press = (init: Partial<KeyboardEvent>) => ({
  key: '',
  code: '',
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...init,
});

describe('matchShortcut', () => {
  it('usa Ctrl en PC y ⌘ en Mac', () => {
    expect(matchShortcut(press({ key: 'z', ctrlKey: true }), false)).toBe('undo');
    expect(matchShortcut(press({ key: 'z', metaKey: true }), true)).toBe('undo');
    expect(matchShortcut(press({ key: 'z', ctrlKey: true }), true)).toBeUndefined();
  });

  it('distingue Mayús y acepta la tecla en mayúscula', () => {
    expect(matchShortcut(press({ key: 'Z', ctrlKey: true, shiftKey: true }), false)).toBe('redo');
  });

  it('reconoce los dígitos por posición, aunque Alt cambie el carácter', () => {
    expect(matchShortcut(press({ key: '¡', code: 'Digit1', altKey: true }), true)).toBe(
      'toggle-media',
    );
  });

  it('ignora teclas sin modificador', () => {
    expect(matchShortcut(press({ key: 'z', code: 'KeyZ' }), false)).toBeUndefined();
  });
});

it('no hay dos atajos con la misma combinación', () => {
  const combos = SHORTCUTS.flatMap((s) =>
    s.combos.map((c) => formatCombo(c, false, { shiftKey: 'Shift', keys: {} })),
  );
  expect(new Set(combos).size).toBe(combos.length);
});
