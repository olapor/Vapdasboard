export type LogFields = Record<string, string | number | boolean | undefined>;

export interface Logger {
  info: (event: string, fields?: LogFields) => void;
  warn: (event: string, fields?: LogFields) => void;
  error: (event: string, error: unknown, fields?: LogFields) => void;
  /** Añade los mismos campos a todo lo que se registre. */
  with: (fields: LogFields) => Logger;
}

const MAX_TEXT = 4000;

/**
 * Una línea de JSON por suceso. No hay que pasarle nada que identifique a una persona: ni el dueño del
 * trabajo, ni nombres de proyectos o archivos, ni textos del documento.
 */
export function createLogger(
  write: (line: string) => void = (line) => process.stdout.write(line),
  common: LogFields = {},
): Logger {
  const log = (level: string, event: string, fields: LogFields = {}) => {
    const entry = { time: new Date().toISOString(), level, event, ...common, ...fields };
    write(`${JSON.stringify(entry)}\n`);
  };
  return {
    info: (event, fields) => log('info', event, fields),
    warn: (event, fields) => log('warn', event, fields),
    error: (event, error, fields) => log('error', event, { ...fields, error: describe(error) }),
    with: (fields) => createLogger(write, { ...common, ...fields }),
  };
}

export const silentLogger: Logger = createLogger(() => undefined);

export function describe(error: unknown): string {
  if (!(error instanceof Error)) return String(error).slice(0, MAX_TEXT);
  const cause = error.cause === undefined ? '' : `\ncausa: ${describe(error.cause)}`;
  return `${error.stack ?? error.message}${cause}`.slice(0, MAX_TEXT);
}
