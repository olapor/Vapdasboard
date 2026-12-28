import { SourceError } from '../frames/media-library';
import { RenderError } from '../render/compositor';

export type ExportErrorCode =
  /** El proyecto no dura nada. */
  | 'empty'
  /** El dispositivo no codifica H.264 con esa resolución, esos fps y ese bitrate. */
  | 'unsupported-video'
  /** No se ha podido preparar el codificador AAC. */
  | 'unsupported-audio'
  /** Sin WebGL2, o sin memoria gráfica para una imagen de ese tamaño. */
  | 'graphics-unavailable'
  /** El sistema ha retirado la tarjeta gráfica y no la ha devuelto. */
  | 'graphics-lost'
  /** Un archivo del proyecto ya no está en el almacén. `detail` es su clave. */
  | 'source-missing'
  /** Está, pero no se puede leer o decodificar. `detail` es su clave. */
  | 'source-unreadable'
  | 'storage-full'
  /** Se está guardando en memoria, sin otra salida, y no cabe más. */
  | 'memory-limit'
  /** El codificador o la escritura han fallado a mitad. */
  | 'failed';

export class ExportError extends Error {
  constructor(
    readonly code: ExportErrorCode,
    readonly detail = '',
    cause?: unknown,
  ) {
    super(detail ? `${code}: ${detail}` : code, { cause });
    this.name = 'ExportError';
  }
}

/** Convierte cualquier fallo de la exportación en uno que se pueda explicar. */
export function asExportError(error: unknown): ExportError {
  if (error instanceof ExportError) return error;
  if (error instanceof SourceError) {
    const { assetId, reason } = error.problem;
    return new ExportError(`source-${reason}`, assetId, error);
  }
  if (error instanceof RenderError) {
    const code = error.code === 'context-lost' ? 'graphics-lost' : 'graphics-unavailable';
    return new ExportError(code, '', error);
  }
  if (error instanceof Error && error.name === 'QuotaExceededError') {
    return new ExportError('storage-full', '', error);
  }
  return new ExportError('failed', '', error);
}
