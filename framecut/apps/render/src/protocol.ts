import type { ExportSettings, ProjectDocument } from '@framecut/core';

/** Lo que el servidor pide a la página que compone. */
export interface PageJob {
  document: ProjectDocument;
  settings: ExportSettings;
  frames: number;
  /** Muestras por canal. */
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

/** Bytes por fila de NV12: el motor los entrega de cuatro en cuatro. */
export const rowBytes = ({ width }: Pick<ExportSettings, 'width'>) => Math.ceil(width / 4) * 4;

/** NV12: todas las filas de luma y después la mitad de croma. */
export const frameBytes = (size: Pick<ExportSettings, 'width' | 'height'>) =>
  rowBytes(size) * size.height * 1.5;

/** Dos canales intercalados en coma flotante de 32 bits. */
export const SAMPLE_BYTES = 8;
