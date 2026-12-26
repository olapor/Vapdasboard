import {
  createEditState,
  createMediaClip,
  createProject,
  createTextClip,
  execute,
  secondsToFlicks,
  snapToFrame,
} from '@framecut/core';
import type { Asset, Command, TextPreset, TransitionType } from '@framecut/core';
import type { MediaStore, ProjectRepository } from '@/data';
import { analyzeInWorker } from '@/features/editor/media/analyze-in-worker';
import type { Messages } from '@/i18n/es';

type SampleText = Messages['sample'];

interface Scene {
  file: string;
  title: keyof SampleText['titles'];
  preset: TextPreset;
  transition?: TransitionType;
  /** Tamaño al empezar y al acabar: un movimiento lento da vida a un plano quieto. */
  zoom: readonly [number, number];
}

const SCENES: readonly Scene[] = [
  {
    file: 'atardecer.mp4',
    title: 'intro',
    preset: 'elegant',
    transition: 'circle',
    zoom: [1, 1.15],
  },
  {
    file: 'mar.mp4',
    title: 'cut',
    preset: 'lower-third',
    transition: 'slide-left',
    zoom: [1.15, 1],
  },
  {
    file: 'ciudad.mp4',
    title: 'color',
    preset: 'neon',
    transition: 'zoom',
    zoom: [1, 1.12],
  },
  { file: 'aurora.mp4', title: 'outro', preset: 'cinema', zoom: [1.12, 1] },
];
const MUSIC = 'musica.mp3';

/** La música va a 100 pulsos por minuto: cada plano dura dos compases. */
const SCENE_SECONDS = 4.8;
/** Lo que se deja al principio de cada archivo para que la transición tenga de dónde tirar. */
const HANDLE_SECONDS = 0.6;

/** Crea un montaje de muestra, editable como cualquier otro, y devuelve su identificador. */
export async function createSampleProject(
  text: SampleText,
  repository: ProjectRepository,
  mediaStore: MediaStore,
): Promise<string> {
  const createId = () => crypto.randomUUID();
  const project = createProject({ name: text.name }, { createId, now: new Date() });
  const rate = project.settings.frameRate;
  const at = (seconds: number) => snapToFrame(secondsToFlicks(seconds), rate);

  const names = [...SCENES.map(({ file }) => file), MUSIC];
  const assets = await Promise.all(names.map((name) => importSample(name, createId(), mediaStore)));

  let state = createEditState(project);
  const run = (command: Command) => {
    state = execute(state, command);
  };
  const [audio, video] = project.tracks;
  if (!audio || !video) throw new Error('El proyecto nuevo no tiene pistas');
  const titles = createId();
  run({ type: 'assets.add', payload: { assets } });
  run({ type: 'tracks.add', payload: { id: titles, kind: 'text' } });

  const clipIds = SCENES.map(createId);
  SCENES.forEach(({ title, preset, zoom }, index) => {
    const asset = assets[index];
    const clipId = clipIds[index];
    if (!asset || !clipId) return;
    const start = at(index * SCENE_SECONDS);
    const end = at((index + 1) * SCENE_SECONDS);
    const sourceIn = at(HANDLE_SECONDS);
    const clip = createMediaClip({
      id: clipId,
      assetId: asset.id,
      start,
      duration: end - start,
      sourceIn,
      sourceOut: sourceIn + end - start,
      speed: 1,
    });
    run({ type: 'clips.add', payload: { items: [{ trackId: video.id, clip }] } });
    const last = end - at(1 / 25);
    zoom.forEach((scale, side) => {
      const time = side === 0 ? start : last;
      run({ type: 'keyframes.add', payload: { clipId, property: 'scale', time } });
      run({ type: 'clips.setProperties', payload: { clipId, time, values: { scale } } });
    });
    const titleStart = at(index * SCENE_SECONDS + 0.9);
    const textClip = createTextClip({
      id: createId(),
      start: titleStart,
      duration: at((index + 1) * SCENE_SECONDS - 0.8) - titleStart,
      preset,
      content: text.titles[title],
    });
    run({ type: 'clips.add', payload: { items: [{ trackId: titles, clip: textClip }] } });
  });
  SCENES.forEach(({ transition }, index) => {
    const from = clipIds[index];
    if (!from || !transition) return;
    run({ type: 'transitions.set', payload: { from, type: transition, duration: at(1) } });
  });

  const music = assets.at(-1);
  if (music) {
    const duration = at(SCENES.length * SCENE_SECONDS);
    const id = createId();
    const clip = createMediaClip({
      id,
      assetId: music.id,
      start: 0,
      duration,
      sourceIn: 0,
      sourceOut: duration,
      speed: 1,
    });
    run({ type: 'clips.add', payload: { items: [{ trackId: audio.id, clip }] } });
    run({ type: 'clips.setFade', payload: { clipId: id, edge: 'fadeOut', duration: at(2) } });
  }

  await repository.create(state.document);
  return project.id;
}

/** Pasa por la misma importación que un archivo del usuario. */
async function importSample(name: string, id: string, mediaStore: MediaStore): Promise<Asset> {
  const response = await fetch(`/ejemplo/${name}`);
  if (!response.ok) throw new Error(`No se ha podido descargar ${name}`);
  const file = new File([await response.blob()], name);
  const { asset, thumbnail, peaks } = await analyzeInWorker(
    file,
    () => undefined,
    new AbortController().signal,
  );
  await mediaStore.put({ id, file, thumbnail, peaks });
  return { ...asset, id };
}
