import { describe, expect, it } from 'vitest';
import type { Asset } from '../project/asset';
import { createMediaClip, createTextClip } from '../project/clip';
import { createProject } from '../project/create';
import { IDENTITY_TRANSFORM, NEUTRAL_COLOR, neutralCurves } from '../frame/graph';
import { FLICKS_PER_SECOND } from '../time';
import { snapToFrame } from '../timeline/timing';
import {
  closeGesture,
  createEditState,
  execute,
  HISTORY_LIMIT,
  InvalidCommandError,
  redo,
  undo,
} from './history';
import type { Command, CommandType } from './history';

const image = (id: string): Asset => ({
  kind: 'image',
  id,
  name: `${id}.png`,
  bytes: 10,
  width: 40,
  height: 30,
});

const initial = () => {
  const project = createProject({ name: 'Corto' }, { createId: () => 'id', now: new Date(0) });
  const clip = (id: string, start: number) =>
    createMediaClip({
      id,
      assetId: 'existente',
      start,
      duration: FLICKS_PER_SECOND,
      sourceIn: 0,
      sourceOut: FLICKS_PER_SECOND,
      speed: 1,
    });
  const tracks = project.tracks.map((track) => ({
    ...track,
    id: track.name,
    clips:
      track.kind === 'video' ? [clip('uno', 0), clip('dos', 2 * FLICKS_PER_SECOND)] : track.clips,
  }));
  const video: Asset = {
    kind: 'video',
    id: 'video',
    name: 'v.mp4',
    bytes: 10,
    width: 40,
    height: 30,
    duration: 9 * FLICKS_PER_SECOND,
    averageFrameRate: 25,
    videoCodec: 'H.264',
    audio: { codec: 'AAC', channels: 2, sampleRate: 48000 },
  };
  tracks[1]?.clips.push(
    { ...clip('tres', 4 * FLICKS_PER_SECOND), assetId: 'video' },
    {
      ...clip('cuatro', 5 * FLICKS_PER_SECOND),
      keyframes: {
        x: [
          { time: 0, value: 0, curve: 'linear' },
          { time: FLICKS_PER_SECOND / 5, value: 1, curve: 'linear' },
        ],
      },
      effects: [{ type: 'blur', amount: 1 }],
    },
    clip('cinco', 6 * FLICKS_PER_SECOND),
  );
  tracks[1]?.transitions.push({
    from: 'cuatro',
    to: 'cinco',
    type: 'dissolve',
    duration: FLICKS_PER_SECOND / 5,
  });
  tracks.push({
    id: 'T1',
    kind: 'text',
    name: 'T1',
    muted: false,
    hidden: false,
    locked: false,
    clips: [
      createTextClip({
        id: 'texto',
        start: 0,
        duration: FLICKS_PER_SECOND,
        preset: 'title',
        content: 'Hola',
      }),
      createTextClip({
        id: 'rotulo',
        start: 2 * FLICKS_PER_SECOND,
        duration: FLICKS_PER_SECOND,
        preset: 'subtitle',
        content: 'Adiós',
      }),
    ],
    transitions: [],
  });
  return createEditState({
    ...project,
    assets: { existente: image('existente'), video },
    luts: [{ id: 'cine', name: 'Cine', size: 2, data: 'A'.repeat(32) }],
    tracks,
  });
};

/** Un ejemplo por comando. Al ser un Record, añadir un comando sin ejemplo no compila. */
const samples: { [T in CommandType]: Extract<Command, { type: T }> } = {
  'project.rename': { type: 'project.rename', payload: { name: 'Largo' } },
  'project.updateSettings': {
    type: 'project.updateSettings',
    payload: { width: 1080, height: 1920, frameRate: { num: 30000, den: 1001 } },
  },
  'markers.set': { type: 'markers.set', payload: { time: FLICKS_PER_SECOND, marked: true } },
  'assets.add': { type: 'assets.add', payload: { assets: [image('nuevo')] } },
  'assets.rename': { type: 'assets.rename', payload: { id: 'existente', name: 'Portada' } },
  'assets.remove': { type: 'assets.remove', payload: { ids: ['existente'] } },
  'captions.applyStyle': {
    type: 'captions.applyStyle',
    payload: { trackId: 'T1', style: 'karaoke' },
  },
  'clips.setHighlight': {
    type: 'clips.setHighlight',
    payload: { clipId: 'texto', highlight: { type: 'box', color: '#00ff00' } },
  },
  'captions.rewrite': {
    type: 'captions.rewrite',
    payload: { items: [{ clipId: 'texto', content: 'Otra cosa' }] },
  },
  'captions.matchStyle': { type: 'captions.matchStyle', payload: { clipId: 'texto' } },
  'clips.add': {
    type: 'clips.add',
    payload: {
      items: [
        {
          trackId: 'V1',
          clip: createMediaClip({
            id: 'nuevo',
            assetId: 'existente',
            start: FLICKS_PER_SECOND / 5,
            duration: FLICKS_PER_SECOND / 5,
            sourceIn: 0,
            sourceOut: FLICKS_PER_SECOND / 5,
            speed: 1,
          }),
        },
      ],
    },
  },
  'clips.move': {
    type: 'clips.move',
    payload: { moves: [{ clipId: 'uno', trackId: 'V1', start: FLICKS_PER_SECOND * 2 }] },
  },
  'clips.trim': { type: 'clips.trim', payload: { clipId: 'uno', edge: 'end', time: 0 } },
  'clips.split': {
    type: 'clips.split',
    payload: { time: FLICKS_PER_SECOND / 5, splits: [{ clipId: 'uno', newId: 'mitad' }] },
  },
  'clips.remove': { type: 'clips.remove', payload: { clipIds: ['uno'], ripple: true } },
  'clips.setSpeed': { type: 'clips.setSpeed', payload: { clipId: 'tres', speed: 0.5 } },
  'clips.setSpeedRamp': {
    type: 'clips.setSpeedRamp',
    payload: {
      clipId: 'tres',
      ramp: [
        { at: 0, speed: 0.5 },
        { at: FLICKS_PER_SECOND, speed: 2 },
      ],
    },
  },
  'clips.setProperties': {
    type: 'clips.setProperties',
    payload: { clipId: 'cuatro', time: 5 * FLICKS_PER_SECOND, values: { x: 0.5, scale: 2 } },
  },
  'clips.setColor': {
    type: 'clips.setColor',
    payload: { clipId: 'uno', changes: { exposure: 0.5 } },
  },
  'clips.setEffect': {
    type: 'clips.setEffect',
    payload: { clipId: 'uno', effect: { type: 'grain', amount: 0.5 } },
  },
  'clips.removeEffect': {
    type: 'clips.removeEffect',
    payload: { clipId: 'cuatro', type: 'blur' },
  },
  'clips.setFade': {
    type: 'clips.setFade',
    payload: { clipId: 'tres', edge: 'fadeIn', duration: FLICKS_PER_SECOND / 5 },
  },
  'clips.setText': {
    type: 'clips.setText',
    payload: { clipId: 'texto', changes: { content: 'Adiós', box: '#112233' } },
  },
  'clips.setFraming': {
    type: 'clips.setFraming',
    payload: { clipId: 'uno', changes: { fit: 'cover', flipX: true }, crop: { left: 0.2 } },
  },
  'clips.setBlend': { type: 'clips.setBlend', payload: { clipId: 'uno', blend: 'screen' } },
  'clips.setChroma': {
    type: 'clips.setChroma',
    payload: {
      clipId: 'uno',
      chroma: { color: '#00ff00', tolerance: 0.3, softness: 0.1, spill: 0.5 },
    },
  },
  'clips.setCurve': {
    type: 'clips.setCurve',
    payload: {
      clipId: 'uno',
      channel: 'red',
      points: [
        { x: 0, y: 0.1 },
        { x: 1, y: 1 },
      ],
    },
  },
  'clips.applyFilter': {
    type: 'clips.applyFilter',
    payload: { clipId: 'cuatro', filter: 'noir' },
  },
  'clips.setLut': {
    type: 'clips.setLut',
    payload: { clipId: 'cuatro', lut: { id: 'cine', amount: 0.5 } },
  },
  'luts.add': {
    type: 'luts.add',
    payload: { id: 'nueva', name: 'Nueva', size: 2, data: 'A'.repeat(32) },
  },
  'luts.remove': { type: 'luts.remove', payload: { id: 'cine' } },
  'clips.setTextAnimation': {
    type: 'clips.setTextAnimation',
    payload: {
      clipId: 'texto',
      edge: 'in',
      animation: { type: 'slide-up', duration: FLICKS_PER_SECOND / 5 },
    },
  },
  'clips.reset': { type: 'clips.reset', payload: { clipId: 'cuatro', section: 'transform' } },
  'keyframes.add': {
    type: 'keyframes.add',
    payload: { clipId: 'cuatro', property: 'x', time: (27 * FLICKS_PER_SECOND) / 5 },
  },
  'keyframes.remove': {
    type: 'keyframes.remove',
    payload: { clipId: 'cuatro', property: 'x', time: 5 * FLICKS_PER_SECOND },
  },
  'keyframes.setCurve': {
    type: 'keyframes.setCurve',
    payload: { clipId: 'cuatro', property: 'x', time: 5 * FLICKS_PER_SECOND, curve: 'smooth' },
  },
  'transitions.set': {
    type: 'transitions.set',
    payload: { from: 'tres', type: 'wipe-left', duration: FLICKS_PER_SECOND / 5 },
  },
  'transitions.remove': { type: 'transitions.remove', payload: { from: 'cuatro' } },
  'clips.trimRipple': {
    type: 'clips.trimRipple',
    payload: { clipId: 'tres', edge: 'end', time: 0 },
  },
  'clips.insertRipple': {
    type: 'clips.insertRipple',
    payload: {
      trackId: 'V1',
      clip: createMediaClip({
        id: 'insertado',
        assetId: 'existente',
        start: FLICKS_PER_SECOND,
        duration: FLICKS_PER_SECOND,
        sourceIn: 0,
        sourceOut: FLICKS_PER_SECOND,
        speed: 1,
      }),
    },
  },
  'clips.removeRanges': {
    type: 'clips.removeRanges',
    payload: {
      clipId: 'uno',
      ranges: [{ start: 0, end: FLICKS_PER_SECOND / 5 }],
      newIds: ['trozo'],
    },
  },
  'clips.detachAudio': {
    type: 'clips.detachAudio',
    payload: { clipId: 'tres', trackId: 'A1', newId: 'sonido' },
  },
  'clips.replaceMedia': {
    type: 'clips.replaceMedia',
    payload: { clipId: 'uno', assetId: 'video' },
  },
  'clips.closeGaps': { type: 'clips.closeGaps', payload: { trackId: 'V1' } },
  'clips.applyLook': {
    type: 'clips.applyLook',
    payload: {
      clipIds: ['uno'],
      look: {
        transform: { ...IDENTITY_TRANSFORM, x: 1 },
        color: NEUTRAL_COLOR,
        curves: neutralCurves(),
        blend: 'normal',
        effects: [{ type: 'grain', amount: 1 }],
      },
    },
  },
  'clips.setVolumeCurve': {
    type: 'clips.setVolumeCurve',
    payload: { clipId: 'tres', curve: [{ time: 0, value: 0.5, curve: 'smooth' }] },
  },
  'clips.setKeepPitch': {
    type: 'clips.setKeepPitch',
    payload: { clipId: 'tres', keepPitch: false },
  },
  'tracks.move': { type: 'tracks.move', payload: { trackId: 'V1', offset: 1 } },
  'tracks.add': { type: 'tracks.add', payload: { id: 'nueva', kind: 'video' } },
  'tracks.remove': { type: 'tracks.remove', payload: { trackId: 'V1' } },
  'tracks.update': {
    type: 'tracks.update',
    payload: { trackId: 'V1', changes: { muted: true } },
  },
};

const background = (value: string): Command => ({
  type: 'project.updateSettings',
  payload: { background: value },
});

/** Crean algo nuevo cada vez: repetirlos sí es un cambio. */
const ALWAYS_CHANGES = new Set<CommandType>([
  'clips.add',
  'tracks.add',
  'tracks.move',
  'clips.removeRanges',
]);

describe.each(Object.values(samples))('$type', (command) => {
  it('es reversible y repetible', () => {
    const before = initial();
    const after = execute(before, command);
    expect(after.document).not.toEqual(before.document);
    expect(undo(after).document).toEqual(before.document);
    expect(redo(undo(after)).document).toEqual(after.document);
  });

  it.skipIf(ALWAYS_CHANGES.has(command.type))(
    'repetirlo sin cambios no ensucia el historial',
    () => {
      const once = execute(initial(), command);
      expect(execute(once, command)).toBe(once);
    },
  );
});

describe('historial', () => {
  it('un comando nuevo descarta lo rehacible', () => {
    const undone = undo(execute(initial(), samples['project.rename']));
    expect(undone.future).toHaveLength(1);
    expect(execute(undone, background('#ffffff')).future).toHaveLength(0);
  });

  it('deshacer y rehacer sin entradas devuelve el mismo estado', () => {
    const state = initial();
    expect(undo(state)).toBe(state);
    expect(redo(state)).toBe(state);
  });

  it('funde un gesto continuo en una sola entrada', () => {
    let state = initial();
    for (const color of ['#111111', '#222222', '#333333']) {
      state = execute(state, background(color), { mergeKey: 'fondo' });
    }
    expect(state.past).toHaveLength(1);
    const undone = undo(state);
    expect(undone.document.settings.background).toBe('#000000');
    expect(redo(undone).document.settings.background).toBe('#333333');
  });

  it('no funde gestos distintos aunque compartan clave', () => {
    const first = execute(initial(), background('#111111'), { mergeKey: 'fondo' });
    const second = execute(closeGesture(first), background('#222222'), { mergeKey: 'fondo' });
    expect(second.past).toHaveLength(2);
    expect(undo(second).document.settings.background).toBe('#111111');
  });

  it('un comando intermedio cierra el gesto', () => {
    let state = execute(initial(), background('#111111'), { mergeKey: 'fondo' });
    state = execute(state, samples['project.rename']);
    state = execute(state, background('#222222'), { mergeKey: 'fondo' });
    expect(state.past).toHaveLength(3);
  });

  it('no funde con una entrada recuperada al rehacer', () => {
    let state = execute(initial(), background('#111111'), { mergeKey: 'fondo' });
    state = redo(undo(state));
    state = execute(state, background('#222222'), { mergeKey: 'fondo' });
    expect(state.past).toHaveLength(2);
  });

  it('limita su tamaño', () => {
    let state = initial();
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) {
      state = execute(state, { type: 'project.rename', payload: { name: `n${i}` } });
    }
    expect(state.past).toHaveLength(HISTORY_LIMIT);
  });

  it('rechaza contenido no válido sin tocar el documento', () => {
    const state = initial();
    expect(() => execute(state, { type: 'project.rename', payload: { name: '' } })).toThrow(
      InvalidCommandError,
    );
    expect(state.document.name).toBe('Corto');
  });

  it('los marcadores van en orden, sin repetir, y siguen a los fotogramas', () => {
    const mark = (time: number, marked = true): Command => ({
      type: 'markers.set',
      payload: { time, marked },
    });
    let state = execute(initial(), mark(2 * FLICKS_PER_SECOND));
    state = execute(state, mark(FLICKS_PER_SECOND));
    expect(execute(state, mark(FLICKS_PER_SECOND + 1))).toBe(state);
    expect(state.document.markers).toEqual([FLICKS_PER_SECOND, 2 * FLICKS_PER_SECOND]);
    state = execute(state, samples['project.updateSettings']);
    const { frameRate } = state.document.settings;
    expect(state.document.markers).toHaveLength(2);
    for (const time of state.document.markers) expect(time).toBe(snapToFrame(time, frameRate));
    const [first = 0] = state.document.markers;
    expect(execute(state, mark(first, false)).document.markers).toHaveLength(1);
  });

  it('ignora los ajustes sin definir', () => {
    const state = initial();
    const command: Command = { type: 'project.updateSettings', payload: { background: undefined } };
    expect(execute(state, command)).toBe(state);
  });

  it('comparte por referencia lo que no cambia', () => {
    const before = initial();
    const after = execute(before, background('#ffffff'));
    expect(after.document.tracks).toBe(before.document.tracks);
  });
});
