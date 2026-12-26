import { expect, it } from 'vitest';
import { FLICKS_PER_SECOND } from '../time';
import { settleChunks, transcriptCues } from './transcript';
import type { SpokenChunk } from './transcript';

const chunk = (from: number, to: number | null, text: string): SpokenChunk => ({
  timestamp: [from, to],
  text,
});

it('deja para el tramo siguiente la frase que se queda a medias', () => {
  const chunks = [chunk(0, 12, 'Uno.'), chunk(12, 26, 'Dos.'), chunk(26, null, 'Tres y')];
  expect(settleChunks(chunks, 30, false)).toEqual({ settled: chunks.slice(0, 2), next: 26 });
  expect(settleChunks(chunks, 30, true)).toEqual({ settled: chunks, next: 30 });
});

it('siempre avanza', () => {
  expect(settleChunks([], 30, false).next).toBe(30);
  expect(settleChunks([chunk(0, null, 'Sin fin')], 30, false).next).toBe(30);
  const early = [chunk(0, 0.2, 'Eh'), chunk(0.2, null, 'Sin fin')];
  expect(settleChunks(early, 30, false).next).toBe(30);
});

it('parte las frases largas sin perder ni cambiar palabras, y sin huecos', () => {
  const text =
    'El arco iris es un fenómeno óptico, que consiste en la aparición de un arco de luz multicolor; se ve en el cielo cuando los rayos del sol atraviesan pequeñas gotas de agua.';
  const cues = transcriptCues([chunk(10, 20, ` ${text}`)]);
  expect(cues.length).toBeGreaterThan(2);
  expect(cues.map((cue) => cue.text).join(' ')).toBe(text);
  for (const [index, cue] of cues.entries()) {
    expect(cue.text.length).toBeLessThanOrEqual(84);
    expect(cue.start).toBe(cues[index - 1]?.end ?? 10 * FLICKS_PER_SECOND);
  }
  expect(cues.at(-1)?.end).toBe(20 * FLICKS_PER_SECOND);
});

it('parte también lo que se escribe sin espacios', () => {
  const text = '今日はとても天気がいいので散歩に行きました。'.repeat(8);
  const cues = transcriptCues([chunk(0, 25, text)]);
  expect(cues.length).toBeGreaterThan(3);
  expect(cues.map((cue) => cue.text).join('')).toBe(text);
});

it('descarta lo que no es voz y los atascos del modelo', () => {
  const heard = ['[Música]', '(Aplausos)', '♪ ♪', '...', 'No.', 'No.', 'No.', 'No.', 'Sí.'];
  const cues = transcriptCues(heard.map((text, index) => chunk(index, index + 1, text)));
  expect(cues.map(({ text }) => text)).toEqual(['No.', 'No.', 'Sí.']);
});
