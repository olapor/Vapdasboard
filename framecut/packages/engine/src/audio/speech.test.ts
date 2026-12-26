import { expect, it } from 'vitest';
import { audibleStretch, SPEECH_MARGIN, SPEECH_MIX_RATE, SPEECH_RATE, toSpeech } from './speech';

const tone = (hertz: number, seconds: number) =>
  Float32Array.from({ length: seconds * SPEECH_MIX_RATE + 2 * SPEECH_MARGIN }, (_, i) =>
    Math.sin((2 * Math.PI * hertz * (i - SPEECH_MARGIN)) / SPEECH_MIX_RATE),
  );
const peak = (samples: Float32Array) => samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);

it('baja a 16 kHz sin mover la voz ni cambiar su volumen', () => {
  const left = tone(440, 0.5);
  const output = toSpeech({ left, right: left });
  expect(output).toHaveLength(SPEECH_RATE / 2);
  const expected = output.map((_, i) => Math.sin((2 * Math.PI * 440 * i) / SPEECH_RATE));
  expect(peak(output.map((value, i) => value - (expected[i] ?? 0)))).toBeLessThan(0.01);
});

it('quita lo agudo, que si no se oiría como otra nota', () => {
  const left = tone(11000, 0.2);
  expect(peak(toSpeech({ left, right: left }))).toBeLessThan(0.01);
});

it('encuentra el primer tramo con sonido y dónde acaba', () => {
  const samples = new Float32Array(10 * SPEECH_RATE);
  expect(audibleStretch(samples)).toBeUndefined();
  samples.fill(0.1, 2 * SPEECH_RATE, 3 * SPEECH_RATE);
  // Una pausa corta no lo parte.
  samples.fill(0.1, 4 * SPEECH_RATE, 5 * SPEECH_RATE);
  samples.fill(0.1, 8 * SPEECH_RATE, 9 * SPEECH_RATE);
  expect(audibleStretch(samples)).toEqual({
    from: 1.8 * SPEECH_RATE,
    to: 5.2 * SPEECH_RATE,
    ended: true,
  });
  expect(audibleStretch(samples.subarray(7 * SPEECH_RATE, 9 * SPEECH_RATE))).toEqual({
    from: 0.8 * SPEECH_RATE,
    to: 2 * SPEECH_RATE,
    ended: false,
  });
});
