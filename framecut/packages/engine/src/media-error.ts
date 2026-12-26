export type MediaErrorCode =
  /** No es un archivo de vídeo, audio o imagen admitido. */
  | 'unsupported-file'
  /** El formato es conocido, pero este navegador no puede decodificarlo. */
  | 'unsupported-codec'
  | 'damaged'
  | 'too-large'
  | 'too-long'
  | 'storage-full';

export class MediaError extends Error {
  constructor(
    readonly code: MediaErrorCode,
    /** Dato técnico para el mensaje, p. ej. el nombre del códec. */
    readonly detail = '',
  ) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'MediaError';
  }
}
