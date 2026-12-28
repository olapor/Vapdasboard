import { describe, expect, it } from 'vitest';
import type { Command, EditState } from '../commands/history';
import { audioSegments } from '../frame/audio';
import { evaluate } from '../frame/evaluate';
import type { MediaClip, SpeedPoint } from '../project/clip';
import { clipEnd } from '../project/clip';
import { parseProjectDocument } from '../project/parse';
import { FRAME, media, projectWith, run, S } from '../test-project';
import {
  RAMP_PRESETS,
  rampElapsed,
  rampFrom,
  rampShape,
  rampSource,
  sourceTime,
  speedAt,
  speedAtSource,
  timelineTime,
} from './speed-ramp';

const RAMP: SpeedPoint[] = [
  { at: S, speed: 1 },
  { at: 2 * S, speed: 4 },
  { at: 3 * S, speed: 0.5 },
  { at: 4 * S, speed: 0.5 },
];

const setRamp = (ramp: SpeedPoint[], clipId = 'a'): Command => ({
  type: 'clips.setSpeedRamp',
  payload: { clipId, ramp },
});
const clips = (state: EditState) =>
  state.document.tracks
    .flatMap((track) => track.clips)
    .filter((clip): clip is MediaClip => clip.kind === 'media');
const first = (state: EditState) => {
  const [clip] = clips(state);
  if (!clip) throw new Error('Falta el clip');
  return clip;
};
/** Instante del original que se ve en cada fotograma. */
const seen = (state: EditState) => {
  const end = Math.max(...clips(state).map(clipEnd));
  return Array.from({ length: Math.round(end / FRAME) }, (_, index) => {
    const layer = evaluate(state.document, index * FRAME).layers[0];
    return layer?.kind === 'clip' && layer.source.kind === 'video' ? layer.source.time : -1;
  });
};
const expectClose = (actual: number[], expected: number[], margin = 2) => {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((time, index) => {
    expect(Math.abs(time - (expected[index] ?? NaN))).toBeLessThanOrEqual(margin);
  });
};

const ramped = () => run(projectWith({ V1: [media('a', 0, 6)] }), setRamp(RAMP));

describe('curva de velocidad', () => {
  it('coincide con sumar paso a paso', () => {
    const steps = 100_000;
    const to = 5 * S;
    let elapsed = 0;
    for (let i = 0; i < steps; i++) {
      elapsed += to / steps / speedAtSource({ speed: 1, ramp: RAMP }, ((i + 0.5) * to) / steps);
    }
    const exact = rampElapsed(RAMP, to) - rampElapsed(RAMP, 0);
    expect(Math.abs(exact / elapsed - 1)).toBeLessThan(1e-6);
  });

  it('ida y vuelta, también fuera de los puntos', () => {
    for (let source = -S; source < 7 * S; source += S / 7) {
      expect(Math.abs(rampSource(RAMP, rampElapsed(RAMP, source)) - source)).toBeLessThan(0.01);
    }
    const clip = first(ramped());
    for (let time = 0; time < clip.duration; time += FRAME) {
      expect(Math.abs(timelineTime(clip, sourceTime(clip, time)) - time)).toBeLessThan(4);
    }
  });

  it('plana equivale a la velocidad fija', () => {
    const flat = [
      { at: 0, speed: 2 },
      { at: 6 * S, speed: 2 },
    ];
    const base = projectWith({ V1: [media('a', 0, 6)] });
    const curved = run(base, setRamp(flat));
    const fixed = run(base, { type: 'clips.setSpeed', payload: { clipId: 'a', speed: 2 } });
    expect(first(curved).duration).toBe(first(fixed).duration);
    expectClose(seen(curved), seen(fixed));
  });
});

describe('clips con curva', () => {
  it('conserva el tramo de origen, dura fotogramas enteros y empuja al siguiente', () => {
    const base = projectWith({ V1: [media('a', 0, 6), media('b', 6, 1)] });
    const slow = RAMP.map(({ at }) => ({ at, speed: 0.5 }));
    const state = run(base, setRamp(slow));
    const [a, b] = clips(state);
    expect(a).toMatchObject({ sourceIn: 0, sourceOut: 6 * S, duration: 12 * S, speed: 1 });
    expect(b?.start).toBe(12 * S);
    expect(first(ramped()).duration % FRAME).toBe(0);
  });

  it('dividir no cambia ningún fotograma', () => {
    const whole = ramped();
    for (const frame of [1, 20, 37, first(whole).duration / FRAME - 1]) {
      const split = run(whole, {
        type: 'clips.split',
        payload: { time: frame * FRAME, splits: [{ clipId: 'a', newId: 'b' }] },
      });
      expect(clips(split)).toHaveLength(2);
      expectClose(seen(split), seen(whole));
    }
  });

  it('recortar por un lado y volver a alargar lo deja como estaba', () => {
    const whole = ramped();
    const { duration } = first(whole);
    const trim = (edge: 'start' | 'end', time: number): Command => ({
      type: 'clips.trim',
      payload: { clipId: 'a', edge, time },
    });
    const shorter = run(whole, trim('start', 30 * FRAME), trim('end', duration - 20 * FRAME));
    expectClose(seen(shorter).slice(30), seen(whole).slice(30, -20));
    const back = run(shorter, trim('start', 0), trim('end', duration));
    expectClose(seen(back), seen(whole));
  });

  it('no se alarga más de lo que da el original', () => {
    const state = run(ramped(), {
      type: 'clips.trim',
      payload: { clipId: 'a', edge: 'end', time: 1000 * S },
    });
    const clip = first(state);
    const asset = state.document.assets[clip.assetId];
    const available = asset?.kind === 'video' ? asset.duration : 0;
    expect(clip.sourceOut).toBeLessThanOrEqual(available + 1);
    expect(sourceTime(clip, clipEnd(clip) + FRAME)).toBeGreaterThan(available);
  });

  it('los keyframes siguen en el mismo momento del original', () => {
    const keyed = run(projectWith({ V1: [media('a', 0, 6)] }), {
      type: 'keyframes.add',
      payload: { clipId: 'a', property: 'scale', time: 3 * S },
    });
    const clip = first(run(keyed, setRamp(RAMP)));
    const time = clip.keyframes.scale?.[0]?.time ?? NaN;
    expect(Math.abs(sourceTime(clip, clip.start + time) - 3 * S)).toBeLessThan(5);
  });

  it('una velocidad fija la sustituye, y al revés', () => {
    const fixed = run(ramped(), { type: 'clips.setSpeed', payload: { clipId: 'a', speed: 1 } });
    expect(first(fixed)).toEqual(first(projectWith({ V1: [media('a', 0, 6)] })));
    const fast = run(fixed, { type: 'clips.setSpeed', payload: { clipId: 'a', speed: 3 } });
    expect(first(run(fast, setRamp(RAMP)))).toEqual(first(ramped()));
  });

  it('el sonido lleva la misma curva y avanza con la imagen', () => {
    const [segment] = audioSegments(ramped().document);
    expect(segment).toMatchObject({ ramp: RAMP, sourceIn: 0, duration: first(ramped()).duration });
  });

  it('en un corte de un mismo clip el cruce no altera el volumen', () => {
    const state = run(
      ramped(),
      {
        type: 'clips.split',
        payload: { time: 30 * FRAME, splits: [{ clipId: 'a', newId: 'b' }] },
      },
      { type: 'transitions.set', payload: { from: 'a', type: 'dissolve', duration: 10 * FRAME } },
    );
    const [a, b] = audioSegments(state.document);
    if (!a || !b) throw new Error('Faltan tramos');
    // Rampas rectas: suman siempre uno.
    expect(a.gain.at(-1)?.value).toBe(0);
    const cut = a.gain.find(({ time }) => a.start + time === 30 * FRAME);
    expect(cut?.value).toBeCloseTo(0.5);
    // El segundo empieza antes de su corte, donde le toca según la curva.
    const clip = clips(state)[1];
    expect(clip && b.sourceIn).toBe(clip && sourceTime(clip, b.start));
  });

  it('se guarda y se vuelve a abrir', () => {
    const { document } = ramped();
    expect(parseProjectDocument(document)).toEqual({ ok: true, document });
    const both = { ...first(ramped()), speed: 2 };
    const broken = {
      ...document,
      tracks: document.tracks.map((track) =>
        track.clips.length > 0 ? { ...track, clips: [both] } : track,
      ),
    };
    expect(parseProjectDocument(broken)).toMatchObject({ ok: false, reason: 'invalid' });
  });
});

describe('formas preparadas', () => {
  it.each(Object.entries(RAMP_PRESETS))('%s va de un borde al otro', (_, preset) => {
    const base = projectWith({ V1: [media('a', 0, 6)] });
    const state = run(base, setRamp(rampFrom(first(base), preset)));
    const clip = first(state);
    rampShape(clip).forEach(({ x, speed }, index) => {
      expect(x).toBeCloseTo(preset[index]?.x ?? NaN, 6);
      expect(speed).toBeCloseTo(preset[index]?.speed ?? NaN, 6);
    });
    expect(speedAt(clip, 0)).toBeCloseTo(preset[0]?.speed ?? NaN);
  });
});
