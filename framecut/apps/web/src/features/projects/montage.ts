import {
  createEditState,
  createMediaClip,
  createProject,
  createTextClip,
  execute,
  secondsToFlicks,
  snapToFrame,
} from '@framecut/core';
import type {
  Asset,
  Command,
  FilterName,
  LayerTransform,
  MediaClip,
  ProjectDocument,
  ProjectSettings,
  TextPreset,
  TextStyle,
  TransitionType,
} from '@framecut/core';

/** Un plano del montaje. Los tiempos van en segundos. */
export interface MontageScene {
  asset: Asset;
  seconds: number;
  /** Lo que se deja al principio del archivo para que la transición tenga de dónde tirar. */
  handle?: number;
  /** Tamaño al empezar y al acabar: un movimiento lento da vida a un plano quieto. */
  zoom?: readonly [number, number];
  /** Paso al plano siguiente. */
  transition?: { type: TransitionType; seconds: number };
  filter?: FilterName;
}

export interface MontageTitle {
  content: string;
  preset: TextPreset;
  from: number;
  to: number;
  text?: Partial<TextStyle>;
  transform?: Partial<LayerTransform>;
}

export interface MontageOverlay extends Pick<MediaClip, 'transform' | 'animation'> {
  asset: Asset;
  from: number;
  to: number;
}

export interface Montage {
  name: string;
  settings?: Partial<ProjectSettings>;
  scenes: readonly MontageScene[];
  titles: readonly MontageTitle[];
  overlays?: readonly MontageOverlay[];
  music?: { asset: Asset; fadeOut: number };
  /** `cover` llena el cuadro con cualquier proporción. */
  fit?: 'contain' | 'cover';
}

/** Monta un proyecto con las mismas órdenes que usaría una persona: el resultado se edita igual. */
export function buildMontage(montage: Montage): ProjectDocument {
  const createId = () => crypto.randomUUID();
  const { name, settings = {}, scenes, titles, overlays = [], music, fit = 'contain' } = montage;
  const project = createProject({ name, settings }, { createId, now: new Date() });
  const rate = project.settings.frameRate;
  const at = (seconds: number) => snapToFrame(secondsToFlicks(seconds), rate);

  let state = createEditState(project);
  const run = (command: Command) => {
    state = execute(state, command);
  };
  const [audio, video] = project.tracks;
  if (!audio || !video) throw new Error('El proyecto nuevo no tiene pistas');
  const assets = [
    ...scenes.map(({ asset }) => asset),
    ...overlays.map(({ asset }) => asset),
    ...(music ? [music.asset] : []),
  ];
  run({ type: 'assets.add', payload: { assets } });

  let elapsed = 0;
  const placed = scenes.map((scene) => {
    const start = at(elapsed);
    elapsed += scene.seconds;
    const duration = at(elapsed) - start;
    const sourceIn = at(scene.handle ?? 0);
    const id = createId();
    const clip = createMediaClip({
      id,
      assetId: scene.asset.id,
      start,
      duration,
      sourceIn,
      sourceOut: sourceIn + duration,
      speed: 1,
    });
    clip.framing.fit = fit;
    run({ type: 'clips.add', payload: { items: [{ trackId: video.id, clip }] } });
    if (scene.filter) {
      run({ type: 'clips.applyFilter', payload: { clipId: id, filter: scene.filter } });
    }
    const last = start + duration - at(rate.den / rate.num);
    scene.zoom?.forEach((scale, side) => {
      const time = side === 0 ? start : last;
      run({ type: 'keyframes.add', payload: { clipId: id, property: 'scale', time } });
      run({ type: 'clips.setProperties', payload: { clipId: id, time, values: { scale } } });
    });
    return { id, scene };
  });
  for (const { id, scene } of placed) {
    if (!scene.transition) continue;
    const { type, seconds } = scene.transition;
    run({ type: 'transitions.set', payload: { from: id, type, duration: at(seconds) } });
  }

  if (overlays.length > 0) {
    const trackId = createId();
    run({ type: 'tracks.add', payload: { id: trackId, kind: 'video' } });
    for (const { asset, from, to, ...look } of overlays) {
      const start = at(from);
      const duration = at(to) - start;
      const timing = { start, duration, sourceIn: 0, sourceOut: duration, speed: 1 };
      const clip = {
        ...createMediaClip({ id: createId(), assetId: asset.id, ...timing }),
        ...look,
      };
      run({ type: 'clips.add', payload: { items: [{ trackId, clip }] } });
    }
  }

  const trackId = createId();
  run({ type: 'tracks.add', payload: { id: trackId, kind: 'text' } });
  for (const { content, preset, from, to, text, transform } of titles) {
    const start = at(from);
    const position = { id: createId(), start, duration: at(to) - start };
    const clip = createTextClip({ ...position, preset, content });
    Object.assign(clip.text, text);
    Object.assign(clip.transform, transform);
    run({ type: 'clips.add', payload: { items: [{ trackId, clip }] } });
  }

  if (music) {
    const duration = at(elapsed);
    const id = createId();
    const timing = { start: 0, duration, sourceIn: 0, sourceOut: duration, speed: 1 };
    const clip = createMediaClip({ id, assetId: music.asset.id, ...timing });
    run({ type: 'clips.add', payload: { items: [{ trackId: audio.id, clip }] } });
    const fade = at(music.fadeOut);
    run({ type: 'clips.setFade', payload: { clipId: id, edge: 'fadeOut', duration: fade } });
  }
  return state.document;
}
