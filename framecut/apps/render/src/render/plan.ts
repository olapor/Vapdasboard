import {
  exportFrameCount,
  exportSettingsSchema,
  FLICKS_PER_SECOND,
  frameDuration,
  audioSegments,
  parseProjectDocument,
} from '@framecut/core';
import type { Asset, ExportSettings, ProjectDocument } from '@framecut/core';
import { RenderFailure } from '../failure';

export interface RenderLimits {
  maxDurationSeconds: number;
  /** Ancho por alto del archivo de salida. */
  maxPixels: number;
  maxClips: number;
  maxOutputBytes: number;
  maxSourceBytes: number;
}

/** Todo lo que hay que saber antes de empezar, ya validado. */
export interface RenderPlan {
  document: ProjectDocument;
  settings: ExportSettings;
  frames: number;
  /** Muestras por canal. Cero si nada suena: el archivo sale sin pista de sonido. */
  samples: number;
  /** Recursos que se van a ver o a oír. */
  assets: Asset[];
}

/** Las claves acaban siendo nombres de archivo: nada que pueda salir de su carpeta. */
const ASSET_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

/** Valida la petición. Tanto el documento como los ajustes son entrada no fiable. */
export function planRender(input: unknown, options: unknown, limits: RenderLimits): RenderPlan {
  const document = parseDocument(input);
  const parsed = exportSettingsSchema.safeParse(options);
  if (!parsed.success) throw new RenderFailure('invalid-settings', parsed.error.message);
  const settings = parsed.data;
  const frames = exportFrameCount(document, settings);
  if (frames === 0) throw new RenderFailure('empty-project');
  const duration = frames * frameDuration(settings.frameRate);
  assertWithin(document, settings, duration / FLICKS_PER_SECOND, limits);
  const sampleFlicks = FLICKS_PER_SECOND / document.settings.sampleRate;
  return {
    document,
    settings,
    frames,
    samples: audioSegments(document).length > 0 ? Math.ceil(duration / sampleFlicks) : 0,
    assets: usedAssets(document),
  };
}

function parseDocument(input: unknown): ProjectDocument {
  const result = parseProjectDocument(input);
  if (!result.ok) {
    const code = result.reason === 'newer-version' ? 'newer-document' : 'invalid-document';
    throw new RenderFailure(code, result.detail);
  }
  for (const [id, asset] of Object.entries(result.document.assets)) {
    if (asset.id !== id || !ASSET_ID.test(id)) {
      throw new RenderFailure('invalid-document', 'clave de recurso no válida');
    }
  }
  return result.document;
}

function assertWithin(
  document: ProjectDocument,
  { width, height, videoBitrate, audioBitrate }: ExportSettings,
  seconds: number,
  limits: RenderLimits,
): void {
  const clips = document.tracks.reduce((total, track) => total + track.clips.length, 0);
  const measured = [
    ['duración', seconds, limits.maxDurationSeconds],
    ['píxeles', width * height, limits.maxPixels],
    ['clips', clips, limits.maxClips],
    ['tamaño', ((videoBitrate + audioBitrate) / 8) * seconds, limits.maxOutputBytes],
  ] as const;
  for (const [what, value, max] of measured) {
    if (value > max) throw new RenderFailure('limit-exceeded', `${what}: ${value} > ${max}`);
  }
}

function usedAssets(document: ProjectDocument): Asset[] {
  const used = new Set<Asset>();
  for (const track of document.tracks) {
    const seen = track.kind !== 'audio' && !track.hidden;
    for (const clip of track.clips) {
      const asset = clip.kind === 'media' ? document.assets[clip.assetId] : undefined;
      if (!asset) continue;
      const heard = !track.muted && asset.kind !== 'image' && asset.audio !== null;
      if (heard || (seen && asset.kind !== 'audio')) used.add(asset);
    }
  }
  return [...used];
}
