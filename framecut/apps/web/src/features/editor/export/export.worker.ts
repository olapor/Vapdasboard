import type { ExportSettings, GifSettings, ProjectDocument } from '@framecut/core';
import { ExportError, exportGif, exportMp4 } from '@framecut/engine';
import type { ExportErrorCode } from '@framecut/engine';
import { mediaStore } from '@/data';
import { loadDocumentFonts, registerFonts } from '../preview/fonts';
import type { FontFile } from '../preview/fonts';
import { FILE_TYPES, MEMORY_LIMIT, openTarget } from './destination';
import type { ExportTarget } from './destination';
import { createMemoryFile } from './memory-file';

export type ExportJob =
  { format: 'mp4'; settings: ExportSettings } | { format: 'gif'; settings: GifSettings };

export interface ExportRequest {
  document: ProjectDocument;
  job: ExportJob;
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
  const { document, job, fonts, target } = data;
  try {
    // Con otra letra, el vídeo no sería el que se ha visto.
    registerFonts(fonts);
    await loadDocumentFonts(document);
  } catch (error) {
    console.error(error);
    post({ type: 'failed', code: 'fonts', detail: '' });
    return;
  }
  try {
    const { writable, blob } =
      target.kind === 'memory'
        ? createMemoryFile(MEMORY_LIMIT, FILE_TYPES[job.format].mime)
        : { writable: await openTarget(target), blob: () => undefined };
    const options = {
      document,
      writable,
      load: async (assetId: string) => (await mediaStore.get(assetId))?.file,
      onProgress: report,
    };
    if (job.format === 'gif') await exportGif({ ...options, settings: job.settings });
    else await exportMp4({ ...options, settings: job.settings });
    post({ type: 'done', blob: blob() });
  } catch (error) {
    console.error(error);
    const known = error instanceof ExportError ? error : new ExportError('failed', '', error);
    post({ type: 'failed', code: known.code, detail: known.detail });
  }
};

let reportedAt = 0;

function report(frames: number, total: number) {
  const now = performance.now();
  if (frames < total && now - reportedAt < REPORT_INTERVAL) return;
  reportedAt = now;
  post({ type: 'progress', frames, total });
}
