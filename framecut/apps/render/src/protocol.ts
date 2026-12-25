import type { ExportSettings, ProjectDocument } from '@framecut/core';

/** Lo que el servidor pide a la página que compone. */
export interface PageJob {
  document: ProjectDocument;
  settings: ExportSettings;
  frames: number;
  /** Muestras por canal, o cero si el proyecto no tiene sonido. */
  samples: number;
  /** Recurso de cada archivo entregado a la página, en el mismo orden. */
  assetIds: string[];
}

export type PageOutcome =
  | { ok: true }
  | { ok: false; reason: 'media'; assetId: string; problem: 'missing' | 'unreadable' }
  | { ok: false; reason: 'graphics' };

export interface PageApi {
  renderJob: (job: PageJob) => Promise<PageOutcome>;
}

export type TrackName = 'video' | 'audio';

/** RGBA, con la primera fila abajo, como lo entrega WebGL. */
export const frameBytes = ({ width, height }: Pick<ExportSettings, 'width' | 'height'>) =>
  width * height * 4;

/** Dos canales intercalados en coma flotante de 32 bits. */
export const SAMPLE_BYTES = 8;
