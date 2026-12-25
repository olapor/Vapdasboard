import type { ProjectDocument } from '../project/schema';

/** Tramo de sonido colocado en la timeline. Tiempos en flicks. */
export interface AudioSegment {
  clipId: string;
  assetId: string;
  start: number;
  duration: number;
  sourceIn: number;
  speed: number;
  /** Volumen a lo largo del tramo, con tiempos relativos a su inicio. Se interpola en línea recta. */
  gain: readonly GainPoint[];
}

export interface GainPoint {
  time: number;
  /** 1 es el volumen original. */
  value: number;
}

/** Todo lo que suena en el proyecto. Lo usan la vista previa y la exportación. */
export function audioSegments(document: ProjectDocument): AudioSegment[] {
  return document.tracks
    .filter((track) => !track.muted)
    .flatMap((track) => track.clips)
    .flatMap((clip) => {
      const asset = document.assets[clip.assetId];
      if (!asset || asset.kind === 'image' || !asset.audio) return [];
      const { id: clipId, assetId, start, duration, sourceIn, speed } = clip;
      const gain = [{ time: 0, value: 1 }];
      return [{ clipId, assetId, start, duration, sourceIn, speed, gain }];
    });
}
