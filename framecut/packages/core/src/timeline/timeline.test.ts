import { describe, expect, it } from 'vitest';
import type { Asset } from '../project/asset';
import { clipEnd, createMediaClip, createTextClip } from '../project/clip';
import type { MediaClip } from '../project/clip';
import { createProject } from '../project/create';
import { parseProjectDocument } from '../project/parse';
import { createEditState, execute, undo } from '../commands/history';
import type { Command, EditState } from '../commands/history';
import { evaluate } from '../frame/evaluate';
import type { ProjectDocument } from '../project/schema';
import { FLICKS_PER_SECOND, frameDuration, FRAME_RATES } from '../time';
import { formatTimecode, parseTimecode } from './timecode';
import { initialTiming } from './timing';

const S = FLICKS_PER_SECOND;
const RATE = { num: 25, den: 1 };
const FRAME = frameDuration(RATE);

const video: Asset = {
  kind: 'video',
  id: 'video',
  name: 'v.mp4',
  bytes: 1,
  duration: 10 * S,
  width: 1920,
  height: 1080,
  averageFrameRate: 25,
  videoCodec: 'H.264',
  audio: null,
};
const image: Asset = { kind: 'image', id: 'image', name: 'i.png', bytes: 1, width: 1, height: 1 };
const audio: Asset = {
  kind: 'audio',
  id: 'audio',
  name: 'a.mp3',
  bytes: 1,
  duration: 10 * S,
  audio: { codec: 'MP3', channels: 2, sampleRate: 44100 },
};

const clip = (
  id: string,
  start: number,
  seconds: number,
  extra: Partial<MediaClip> = {},
): MediaClip => ({
  ...createMediaClip({
    id,
    assetId: 'video',
    start: start * S,
    duration: seconds * S,
    sourceIn: 0,
    sourceOut: seconds * S,
    speed: 1,
  }),
  ...extra,
});

/** Los clips de medios de una pista. */
const media = (state: EditState, trackId = 'V1') =>
  (state.document.tracks.find((t) => t.id === trackId)?.clips ?? []).filter(
    (c) => c.kind === 'media',
  );

function setup(...clips: MediaClip[]): EditState {
  const project = createProject({ name: 'x' }, { createId: () => 'id', now: new Date(0) });
  return createEditState({
    ...project,
    assets: { video, image, audio },
    tracks: project.tracks.map((track) => ({
      ...track,
      id: track.name,
      clips: track.kind === 'video' ? clips : [],
    })),
  });
}

const run = (state: EditState, ...commands: Command[]) =>
  commands.reduce((current, command) => execute(current, command), state);

/** Resumen legible: `id[inicio-final]@sourceIn`, en segundos. */
function layout(state: EditState, trackId = 'V1'): string[] {
  const s = (value: number) => Number((value / S).toFixed(3));
  return media(state, trackId).map(
    (c) => `${c.id}[${s(c.start)}-${s(clipEnd(c))}]@${s(c.sourceIn)}`,
  );
}

const move = (clipId: string, start: number, trackId = 'V1'): Command => ({
  type: 'clips.move',
  payload: { moves: [{ clipId, trackId, start: Math.round(start * S) }] },
});
const trim = (clipId: string, edge: 'start' | 'end', time: number): Command => ({
  type: 'clips.trim',
  payload: { clipId, edge, time: Math.round(time * S) },
});

describe('colocar y mover', () => {
  it('sustituye lo que queda debajo: recorta, parte y elimina', () => {
    const state = setup(clip('a', 0, 2), clip('b', 2, 1), clip('c', 3, 5));
    expect(layout(run(state, move('a', 1.6)))).toEqual(['a[1.6-3.6]@0', 'c[3.6-8]@0.6']);
    const inside = run(setup(clip('a', 0, 6), clip('b', 8, 2)), move('b', 2));
    expect(layout(inside)).toEqual(['a[0-2]@0', 'b[2-4]@0', 'a~b[4-6]@4']);
  });

  it('mueve un grupo sin que se recorte a sí mismo', () => {
    const state = setup(clip('a', 0, 2), clip('b', 2, 2));
    const moved = run(state, {
      type: 'clips.move',
      payload: {
        moves: [
          { clipId: 'a', trackId: 'V1', start: S },
          { clipId: 'b', trackId: 'V1', start: 3 * S },
        ],
      },
    });
    expect(layout(moved)).toEqual(['a[1-3]@0', 'b[3-5]@0']);
  });

  it('partir dos veces el mismo clip con otro no repite identificadores', () => {
    const both: Command = {
      type: 'clips.move',
      payload: {
        moves: [
          { clipId: 'a~b', trackId: 'V1', start: 20 * S },
          { clipId: 'b', trackId: 'V1', start: S },
        ],
      },
    };
    const start = setup(clip('a', 0, 6), clip('b', 8, 1));
    for (const again of [move('b', 1), both]) {
      const state = run(start, move('b', 4), move('b', 8), again);
      const ids = media(state).map((c) => c.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toHaveLength(4);
    }
  });

  it('ajusta la posición al fotograma más cercano', () => {
    expect(layout(run(setup(clip('a', 0, 1)), move('a', 1.013)))).toEqual(['a[1-2]@0']);
  });

  it('rechaza una pista incompatible, bloqueada o inexistente', () => {
    const state = setup(clip('a', 0, 1));
    expect(run(state, move('a', 3, 'A1'))).toBe(state);
    expect(run(state, move('a', 3, 'nada'))).toBe(state);
    const locked = run(state, {
      type: 'tracks.update',
      payload: { trackId: 'V1', changes: { locked: true } },
    });
    const commands: Command[] = [
      move('a', 3),
      trim('a', 'end', 0.5),
      { type: 'clips.remove', payload: { clipIds: ['a'], ripple: false } },
      { type: 'clips.setSpeed', payload: { clipId: 'a', speed: 2 } },
    ];
    for (const command of commands) {
      expect(run(locked, command)).toBe(locked);
    }
  });
});

describe('recortar', () => {
  it('recorta por ambos lados y mantiene el origen alineado', () => {
    const state = run(setup(clip('a', 2, 4)), trim('a', 'start', 3), trim('a', 'end', 5));
    expect(layout(state)).toEqual(['a[3-5]@1']);
    expect(media(state)[0]?.sourceOut).toBe(3 * S);
  });

  it('no pide más material del que existe', () => {
    const state = setup(clip('a', 5, 2, { sourceIn: 1 * S, sourceOut: 3 * S }));
    expect(layout(run(state, trim('a', 'start', 0)))).toEqual(['a[4-7]@0']);
    expect(layout(run(state, trim('a', 'end', 60)))).toEqual(['a[5-14]@1']);
  });

  it('una imagen se alarga sin límite', () => {
    const still = clip('a', 0, 5, { assetId: 'image' });
    expect(layout(run(setup(still), trim('a', 'end', 60)))).toEqual(['a[0-60]@0']);
  });

  it('no invade a los vecinos ni baja de un fotograma', () => {
    const middle = clip('b', 3, 2, { sourceIn: 2 * S, sourceOut: 4 * S });
    const state = setup(clip('a', 0, 2), middle, clip('c', 6, 1));
    expect(layout(run(state, trim('b', 'start', 0)))[1]).toBe('b[2-5]@1');
    expect(layout(run(state, trim('b', 'end', 9)))[1]).toBe('b[3-6]@2');
    const tiny = run(state, trim('b', 'end', 0));
    expect(tiny.document.tracks[1]?.clips[1]?.duration).toBe(FRAME);
  });
});

describe('dividir, eliminar y velocidad', () => {
  it('dividir conserva la imagen a ambos lados del corte', () => {
    const state = run(setup(clip('a', 1, 4, { speed: 2, sourceOut: 8 * S })), {
      type: 'clips.split',
      payload: { time: 2 * S, splits: [{ clipId: 'a', newId: 'b' }] },
    });
    expect(layout(state)).toEqual(['a[1-2]@0', 'b[2-5]@2']);
    const [a, b] = media(state);
    expect(a?.sourceOut).toBe(b?.sourceIn);
    expect(b?.sourceOut).toBe(8 * S);
  });

  it('dividir en el borde o fuera no hace nada', () => {
    const state = setup(clip('a', 1, 4));
    for (const time of [0, S, 5 * S, 9 * S]) {
      const command: Command = {
        type: 'clips.split',
        payload: { time, splits: [{ clipId: 'a', newId: 'b' }] },
      };
      expect(run(state, command)).toBe(state);
    }
  });

  it('eliminar puede cerrar el hueco', () => {
    const state = setup(clip('a', 0, 2), clip('b', 3, 1), clip('c', 6, 1));
    const remove = (ripple: boolean): Command => ({
      type: 'clips.remove',
      payload: { clipIds: ['b'], ripple },
    });
    expect(layout(run(state, remove(false)))).toEqual(['a[0-2]@0', 'c[6-7]@0']);
    expect(layout(run(state, remove(true)))).toEqual(['a[0-2]@0', 'c[5-6]@0']);
  });

  it('ralentizar empuja lo justo a los siguientes', () => {
    const state = setup(clip('a', 0, 2), clip('b', 3, 1), clip('c', 9, 1));
    const speed = (value: number): Command => ({
      type: 'clips.setSpeed',
      payload: { clipId: 'a', speed: value },
    });
    expect(layout(run(state, speed(0.5)))).toEqual(['a[0-4]@0', 'b[4-5]@0', 'c[9-10]@0']);
    expect(layout(run(state, speed(2)))).toEqual(['a[0-1]@0', 'b[3-4]@0', 'c[9-10]@0']);
    // Ir y volver recupera la duración original.
    expect(layout(run(state, speed(3), speed(1)))[0]).toBe('a[0-2]@0');
  });

  it('quitar un recurso quita sus clips, y deshacer devuelve todo', () => {
    const state = setup(clip('a', 0, 1), clip('b', 2, 1, { assetId: 'image' }));
    const removed = run(state, { type: 'assets.remove', payload: { ids: ['video'] } });
    expect(layout(removed)).toEqual(['b[2-3]@0']);
    expect(undo(removed).document).toEqual(state.document);
  });
});

describe('pistas', () => {
  it('el vídeo se añade delante y el audio debajo, con nombre propio', () => {
    const state = run(
      setup(),
      { type: 'tracks.add', payload: { id: 'x', kind: 'video' } },
      { type: 'tracks.add', payload: { id: 'y', kind: 'audio' } },
      { type: 'tracks.add', payload: { id: 'z', kind: 'text' } },
    );
    expect(state.document.tracks.map((t) => t.name)).toEqual(['A2', 'A1', 'V1', 'V2', 'T1']);
    // Un vídeo añadido después no tapa los textos.
    const later = run(state, { type: 'tracks.add', payload: { id: 'w', kind: 'video' } });
    expect(later.document.tracks.map((t) => t.name).slice(3)).toEqual(['V2', 'V3', 'T1']);
  });
});

it('cambiar los fps recoloca los clips en la rejilla nueva, sin solapes', () => {
  const clips = Array.from({ length: 40 }, (_, i) =>
    clip(`c${i}`, 0, 0, { start: i * FRAME, duration: FRAME, sourceOut: FRAME }),
  );
  const state = run(setup(...clips), {
    type: 'project.updateSettings',
    payload: { frameRate: { num: 24000, den: 1001 } },
  });
  const frame = frameDuration({ num: 24000, den: 1001 });
  let end = 0;
  for (const c of state.document.tracks[1]?.clips ?? []) {
    expect(c.start % frame).toBe(0);
    expect(c.duration % frame).toBe(0);
    expect(c.start).toBeGreaterThanOrEqual(end);
    end = clipEnd(c);
  }
});

it('cualquier secuencia de ediciones deja un documento válido y reversible', () => {
  // Generador determinista: un fallo se puede repetir.
  let seed = 42;
  const random = (max: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return (seed >> 8) % max;
  };
  const pick = <T>(items: readonly T[]): T | undefined => items[random(items.length || 1)];
  const text = createTextClip({
    id: 't',
    start: S,
    duration: 3 * S,
    preset: 'title',
    content: 'x',
  });
  const start = run(
    setup(clip('a', 0, 3), clip('b', 3, 3), clip('c', 6, 2, { assetId: 'image' })),
    { type: 'tracks.add', payload: { id: 'V2', kind: 'video' } },
    { type: 'tracks.add', payload: { id: 'T1', kind: 'text' } },
    { type: 'clips.add', payload: { items: [{ trackId: 'T1', clip: text }] } },
  );
  const rates = [
    { num: 25, den: 1 },
    { num: 30000, den: 1001 },
    { num: 60, den: 1 },
  ];
  let state = start;
  let transitions = 0;
  let keyframes = 0;
  let conformed = false;
  for (let i = 0; i < 3000; i++) {
    const { document } = state;
    const oneFrame = frameDuration(document.settings.frameRate);
    const placed = { start: random(300) * oneFrame, duration: 50 * oneFrame };
    const track = pick(document.tracks);
    const target = pick(document.tracks.flatMap((t) => t.clips));
    const clipId = target?.id ?? 'nada';
    const time = random(12 * 25) * FRAME + random(1000);
    const inside = (target?.start ?? 0) + random(S);
    const property = pick(['x', 'scale', 'opacity', 'volume'] as const) ?? 'x';
    const edge = pick(['start', 'end'] as const) ?? 'end';
    const command = pick<Command>([
      {
        type: 'clips.move',
        payload: { moves: [{ clipId, trackId: track?.id ?? '', start: time }] },
      },
      { type: 'clips.trim', payload: { clipId, edge, time } },
      { type: 'clips.split', payload: { time: inside, splits: [{ clipId, newId: `n${i}` }] } },
      { type: 'clips.setSpeed', payload: { clipId, speed: 0.25 + random(12) / 4 } },
      {
        type: 'clips.remove',
        payload: { clipIds: random(4) ? [] : [clipId], ripple: random(2) === 0 },
      },
      { type: 'transitions.set', payload: { from: clipId, type: 'dissolve', duration: 1 + time } },
      { type: 'transitions.set', payload: { from: clipId, type: 'wipe-left', duration: S } },
      { type: 'keyframes.add', payload: { clipId, property, time: inside } },
      { type: 'keyframes.remove', payload: { clipId, property, time: inside } },
      {
        type: 'clips.setProperties',
        payload: { clipId, time: inside, values: { [property]: (1 + random(100)) / 100 } },
      },
      { type: 'clips.setFade', payload: { clipId, edge: 'fadeIn', duration: time } },
      { type: 'clips.setFade', payload: { clipId, edge: 'fadeOut', duration: random(S) } },
      {
        type: 'project.updateSettings',
        payload: random(8) ? {} : { frameRate: pick(rates) },
      },
      {
        type: 'clips.add',
        payload: {
          items: random(3)
            ? []
            : [
                { trackId: 'T1', clip: { ...text, ...placed, id: `t${i}` } },
                {
                  trackId: 'V1',
                  clip: clip(`v${i}`, 0, 0, { ...placed, sourceOut: placed.duration }),
                },
              ],
        },
      },
    ]);
    if (!command) continue;
    const before = state;
    state = run(state, command);
    if (state === before) continue;
    expect(undo(state).document, command.type).toEqual(before.document);

    const parsed = parseProjectDocument(state.document);
    expect(parsed.ok || parsed.detail, command.type).toBe(true);
    const ids = state.document.tracks.flatMap((t) => t.clips.map((c) => c.id));
    expect(new Set(ids).size).toBe(ids.length);
    const frame = frameDuration(state.document.settings.frameRate);
    // Al cambiar los fps el clip se redondea a la rejilla y deja de ser exacta esta relación.
    conformed ||= frame !== FRAME;
    for (const t of state.document.tracks) {
      for (const transition of t.transitions) {
        expect(transition.duration % frame).toBe(0);
        transitions++;
      }
      for (const c of t.clips) {
        keyframes += Object.keys(c.keyframes).length;
        if (c.kind === 'text') continue;
        const asset = state.document.assets[c.assetId];
        if (asset?.kind === 'video') expect(c.sourceOut).toBeLessThanOrEqual(asset.duration);
        if (!conformed) {
          expect(Math.abs((c.sourceOut - c.sourceIn) / c.speed - c.duration)).toBeLessThan(
            FRAME + 2,
          );
        }
      }
    }
    checkFrames(state.document, random);
  }
  // Si dejaran de aparecer, la prueba pasaría sin comprobar nada.
  expect(transitions).toBeGreaterThan(100);
  expect(keyframes).toBeGreaterThan(100);
  // Miles de documentos validados: con la máquina ocupada pasa de los 5 s habituales.
}, 60_000);

/** Ninguna imagen ni sonido puede pedir algo que el original no tiene. */
function checkFrames(document: ProjectDocument, random: (max: number) => number) {
  for (let n = 0; n < 5; n++) {
    for (const layer of evaluate(document, random(15 * S)).layers) {
      for (const item of layer.kind === 'transition' ? [layer.from, layer.to] : [layer]) {
        if (item.source.kind !== 'video') continue;
        expect(item.source.time).toBeGreaterThanOrEqual(0);
        expect(item.source.time).toBeLessThan(10 * S);
      }
    }
  }
}

it('un clip nuevo usa todo el recurso, en fotogramas enteros', () => {
  const odd = { ...video, duration: 10 * S + 1234 };
  expect(initialTiming(odd, 0, RATE)).toMatchObject({ duration: 10 * S, sourceOut: 10 * S });
  expect(initialTiming(image, 0, RATE).duration).toBe(5 * S);
});

describe('código de tiempo', () => {
  const at = (frames: number, rate: (typeof FRAME_RATES)[number]) =>
    formatTimecode(frames * frameDuration(rate), rate);

  it('salta números a 29,97 para no desviarse del reloj', () => {
    const rate = FRAME_RATES[3];
    expect(at(1799, rate)).toBe('00:00:59;29');
    expect(at(1800, rate)).toBe('00:01:00;02');
    expect(at(17982, rate)).toBe('00:10:00;00');
    // Ese número no existe: vale por el siguiente.
    expect(parseTimecode('1:00:00', rate)).toBe(parseTimecode('1:00:02', rate));
    expect(at(107892, rate)).toBe('01:00:00;00');
  });

  it.each(FRAME_RATES)('ida y vuelta a $num/$den', (rate) => {
    for (let frame = 0; frame < 40_000; frame += 7) {
      const flicks = frame * frameDuration(rate);
      expect(parseTimecode(formatTimecode(flicks, rate), rate)).toBe(flicks);
    }
  });

  it('acepta formas abreviadas y rechaza lo que no entiende', () => {
    expect(parseTimecode('12', RATE)).toBe(12 * FRAME);
    expect(parseTimecode('3:10', RATE)).toBe(3 * S + 10 * FRAME);
    for (const text of ['', 'abc', '1:2:3:4:5', '-1', '1.5']) {
      expect(parseTimecode(text, RATE)).toBeUndefined();
    }
  });
});
