/**
 * Lo único que se cuenta de un fallo fuera de los registros. Un fallo permanente se repetiría igual
 * en cada intento; uno transitorio depende de la máquina o del momento.
 */
export const FAILURES = {
  'invalid-document': 'permanent',
  /** Lo guardó una versión posterior de la aplicación. */
  'newer-document': 'permanent',
  'invalid-settings': 'permanent',
  'empty-project': 'permanent',
  /** Pasa de la duración, el tamaño o la complejidad que admite este servidor. */
  'limit-exceeded': 'permanent',
  'media-missing': 'permanent',
  'media-unreadable': 'permanent',
  'time-exceeded': 'permanent',
  'memory-exceeded': 'permanent',
  /** La imagen o el sonido han dejado de avanzar. */
  stalled: 'transient',
  'browser-failed': 'transient',
  'encoder-failed': 'transient',
  'output-invalid': 'transient',
  'storage-failed': 'transient',
  /** El worker que lo tenía ha desaparecido. */
  'worker-lost': 'transient',
  internal: 'transient',
} as const satisfies Record<string, 'permanent' | 'transient'>;

export type FailureCode = keyof typeof FAILURES;

export class RenderFailure extends Error {
  /** `detail` es para los registros: nunca se guarda en el trabajo. */
  constructor(
    readonly code: FailureCode,
    detail?: string,
    options?: ErrorOptions,
  ) {
    super(detail ? `${code}: ${detail}` : code, options);
    this.name = 'RenderFailure';
  }

  get transient(): boolean {
    return FAILURES[this.code] === 'transient';
  }
}

export const asFailure = (error: unknown, code: FailureCode = 'internal'): RenderFailure =>
  error instanceof RenderFailure ? error : new RenderFailure(code, undefined, { cause: error });
