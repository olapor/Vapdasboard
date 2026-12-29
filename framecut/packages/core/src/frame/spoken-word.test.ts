import { expect, it } from 'vitest';
import { createTextClip } from '../project/clip';
import { activeHighlight, isKeyword } from './spoken-word';

const clip = (words?: number[]) => ({
  ...createTextClip({
    ...{ id: 'a', start: 100, duration: 100, preset: 'subtitle' as const },
    content: 'uno dos\ntres',
  }),
  highlight: { type: 'color' as const, color: '#ff0000' },
  ...(words && { words }),
});
const wordAt = (time: number, words?: number[]) => activeHighlight(clip(words), time)?.word;

it('sigue los tiempos de cada palabra', () => {
  const words = [10, 40, 90];
  expect([100, 110, 139, 140, 190, 250].map((time) => wordAt(time, words))).toEqual([
    -1, 0, 0, 1, 2, 2,
  ]);
});

it('sin tiempos, o si ya no cuadran con el texto, reparte la duración', () => {
  // Pesos 4, 4 y 5.
  for (const words of [undefined, [0, 90]]) {
    expect([99, 100, 130, 131, 161, 162, 199, 300].map((time) => wordAt(time, words))).toEqual([
      -1, 0, 0, 1, 1, 2, 2, 2,
    ]);
  }
});

it('sin resaltado no hay nada que calcular', () => {
  const plain = clip();
  expect(activeHighlight({ ...plain, highlight: undefined }, 100)).toBeUndefined();
});

it('reconoce las palabras importantes', () => {
  const words = 'Gané 300€ en un negocio increíble, casi el 5%'.split(' ');
  expect(words.filter(isKeyword)).toEqual(['300€', 'negocio', 'increíble,', '5%']);
});
