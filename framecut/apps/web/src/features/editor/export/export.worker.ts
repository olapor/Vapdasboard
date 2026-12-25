import type { ExportSettings, ProjectDocument } from '@framecut/core';
import { ExportError, exportMp4 } from '@framecut/engine';
import type { ExportErrorCode } from '@framecut/engine';
import { mediaStore } from '@/data';
import { loadFonts } from '../preview/fonts';
import type { FontFile } from '../preview/fonts';
import { MEMORY_LIMIT, openTarget } from './destination';
import type { ExportTarget } from './destination';
import { createMemoryFile } from './memory-file';

export interface ExportRequest {
  document: ProjectDocument;
  settings: ExportSettings;
  fonts: FontFile[];
  target: ExportTarget;
}

export type ExportResponse =
  | { type: 'progress'; frames: number; total: number }
  /** `blob` solo si se ha guardado en memoria. */
  | { type: 'done'; blob: Blob | undefined }
  | { type: 'failed'; code: ExportFailureCode; detail: string };

/** `fonts`: no se ha podido cargar la letra de los textos. */
export type ExportFailureCode = ExportErrorCode | 'fonts';

/** Milisegundos entre avisos de progreso: más seguidos no se distinguen. */
const REPORT_INTERVAL = 200;

const post = (response: ExportResponse) => self.postMessage(response);

/** Un Worker por exportación: cancelar es terminarlo. */
self.onmessage = async ({ data }: MessageEvent<ExportRequest>) => {
  const { document, settings, fonts, target } = data;
  try {
    // Con otra letra, el vídeo no sería el que se ha visto.
    if (hasText(document)) await loadFonts(fonts);
  } catch (error) {
    console.error(error);
    post({ type: 'failed', code: 'fonts', detail: '' });
    return;
  }
  try {
    const { writable, blob } =
      target.kind === 'memory'
        ? createMemoryFile(MEMORY_LIMIT)
        : { writable: await openTarget(target), blob: () => undefined };
    await exportMp4({
      document,
      settings,
      writable,
      load: async (assetId) => (await mediaStore.get(assetId))?.file,
      onProgress: report,
    });
    post({ type: 'done', blob: blob() });
  } catch (error) {
    console.error(error);
    const known = error instanceof ExportError ? error : new ExportError('failed', '', error);
    post({ type: 'failed', code: known.code, detail: known.detail });
  }
};

const hasText = ({ tracks }: ProjectDocument) =>
  tracks.some(({ kind, hidden, clips }) => kind === 'text' && !hidden && clips.length > 0);

let reportedAt = 0;

function report(frames: number, total: number) {
  const now = performance.now();
  if (frames < total && now - reportedAt < REPORT_INTERVAL) return;
  reportedAt = now;
  post({ type: 'progress', frames, total });
}
