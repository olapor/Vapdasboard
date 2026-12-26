import { copyFile, mkdir, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import {
  createMediaClip,
  createProject,
  createTextClip,
  FLICKS_PER_SECOND as S,
} from '@framecut/core';
import type {
  Asset,
  Clip,
  ExportSettings,
  MediaClip,
  ProjectDocument,
  ProjectSettings,
  Track,
} from '@framecut/core';

export const FIXTURES = join(import.meta.dirname, '../../web/e2e/fixtures');

/** Medios de prueba. La clave de cada uno es su nombre sin extensión. */
const SOURCES = {
  claqueta: { file: 'claqueta.mp4', seconds: 4, sound: true },
  'h264-aac': { file: 'h264-aac.mp4', seconds: 3, sound: true },
  rgb: { file: 'rgb.mp4', seconds: 3, sound: false },
  hd30: { file: 'hd30.mp4', seconds: 6, sound: true, width: 1920, height: 1080 },
  cortado: { file: 'cortado.mp4', seconds: 3, sound: true },
  falso: { file: 'falso.mp4', seconds: 3, sound: true },
} as const;
export type SourceName = keyof typeof SOURCES;

async function videoAsset(id: SourceName): Promise<Asset> {
  const { file, seconds, sound, ...size } = SOURCES[id];
  const { width, height } = { width: 320, height: 180, ...size };
  return {
    kind: 'video',
    id,
    name: file,
    bytes: (await stat(join(FIXTURES, file))).size,
    duration: seconds * S,
    width,
    height,
    averageFrameRate: 25,
    videoCodec: 'avc',
    audio: sound ? { codec: 'aac', channels: 1, sampleRate: 48000 } : null,
  };
}

/** Copia los medios a una carpeta, con el nombre que espera el almacén. */
export async function copySources(folder: string, ...ids: SourceName[]): Promise<void> {
  await mkdir(folder, { recursive: true });
  for (const id of ids) {
    const { file } = SOURCES[id];
    await copyFile(join(FIXTURES, file), join(folder, `${id}${extname(file)}`));
  }
}

const flicks = (seconds: number) => Math.round(seconds * S);

let nextId = 0;
type ClipInit = Partial<MediaClip> & { assetId: SourceName; seconds: number; at?: number };

export const mediaClip = ({ seconds, at = 0, ...rest }: ClipInit): MediaClip =>
  createMediaClip({
    id: `clip-${nextId++}`,
    start: flicks(at),
    duration: flicks(seconds),
    sourceIn: 0,
    sourceOut: flicks(seconds),
    speed: 1,
    ...rest,
  } as MediaClip);

export const title = (content: string, at: number, seconds: number) =>
  createTextClip({
    id: `texto-${nextId++}`,
    start: flicks(at),
    duration: flicks(seconds),
    preset: 'title',
    content,
  });

export const track = (
  kind: Track['kind'],
  clips: Clip[],
  transitions: Track['transitions'] = [],
): Track => ({
  id: `pista-${nextId++}`,
  kind,
  name: kind,
  muted: false,
  hidden: false,
  locked: false,
  clips,
  transitions,
});

export async function project(
  tracks: Track[],
  settings: Partial<ProjectSettings> = {},
): Promise<ProjectDocument> {
  const base = createProject(
    { name: 'Prueba', settings: { width: 640, height: 360, ...settings } },
    { createId: () => 'proyecto', now: new Date(0) },
  );
  const ids = tracks.flatMap(({ clips }) =>
    clips.flatMap((clip) => (clip.kind === 'media' ? [clip.assetId as SourceName] : [])),
  );
  const assets = await Promise.all([...new Set(ids)].map(videoAsset));
  return { ...base, tracks, assets: Object.fromEntries(assets.map((asset) => [asset.id, asset])) };
}

export const exportSettings = (changes: Partial<ExportSettings> = {}): ExportSettings => ({
  width: 640,
  height: 360,
  frameRate: { num: 25, den: 1 },
  videoBitrate: 2_000_000,
  audioBitrate: 128_000,
  ...changes,
});

/** Vídeo, título con estilo, encuadre, curvas, fusión, color, efecto, transición y sonido a la vez. */
export async function richProject(settings: Partial<ProjectSettings> = {}) {
  const first = mediaClip({ assetId: 'h264-aac', seconds: 2 });
  const second = mediaClip({ assetId: 'claqueta', seconds: 2, at: 2 });
  first.color = { ...first.color, saturation: -0.4, temperature: 0.5, contrast: 0.2 };
  second.effects = [{ type: 'vignette', amount: 0.6 }];
  second.transform = { ...second.transform, scale: 0.8, rotation: 6, x: 0.05 };
  second.framing = { ...second.framing, fit: 'cover', radius: 0.3, flipX: true };
  second.curves = {
    ...second.curves,
    master: [
      { x: 0, y: 0.05 },
      { x: 1, y: 0.95 },
    ],
  };
  // Con letra, contorno y sombra propios, y mezclado con lo de debajo.
  const lettering = createTextClip({
    id: `texto-${nextId++}`,
    start: flicks(0.4),
    duration: flicks(2.8),
    preset: 'comic',
    content: 'FRAMECUT ñ €',
  });
  lettering.blend = 'hard-light';
  // Sin colores vivos: el submuestreo de color de H.264 los emborrona en los bordes, y aquí se mide la composición.
  lettering.text.color = '#f0f0f0';
  if (lettering.text.shadow) lettering.text.shadow.color = '#303030';
  const cut = { from: first.id, to: second.id, type: 'dissolve' as const, duration: flicks(0.8) };
  const music = mediaClip({ assetId: 'h264-aac', seconds: 3, at: 0.4 });
  music.audio = { volume: 0.4, fadeIn: flicks(0.4), fadeOut: flicks(0.4) };
  return project(
    [track('audio', [music]), track('video', [first, second], [cut]), track('text', [lettering])],
    settings,
  );
}

const FULL_HD = { width: 1920, height: 1080, frameRate: { num: 30, den: 1 } };

/** Diez segundos a 1080p30 sin nada que componer: el coste mínimo. */
export const plainProject = async () =>
  project(
    [
      track('video', [
        mediaClip({ assetId: 'hd30', seconds: 5 }),
        mediaClip({ assetId: 'hd30', seconds: 5, at: 5 }),
      ]),
    ],
    FULL_HD,
  );

/** Diez segundos a 1080p30 con dos vídeos, título, color y transición: la carga de referencia. */
export async function benchmarkProject() {
  const first = mediaClip({ assetId: 'hd30', seconds: 5 });
  const second = mediaClip({ assetId: 'hd30', seconds: 5, at: 5 });
  first.color = { ...first.color, contrast: 0.2, saturation: 0.3 };
  const cut = { from: first.id, to: second.id, type: 'dissolve' as const, duration: S };
  return project(
    [track('video', [first, second], [cut]), track('text', [title('FRAMECUT', 1, 8)])],
    FULL_HD,
  );
}
