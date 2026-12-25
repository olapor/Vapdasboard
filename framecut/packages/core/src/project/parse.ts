import { projectDocumentSchema, SCHEMA_VERSION } from './schema';
import type { ProjectDocument } from './schema';

export type ParseFailure = 'invalid' | 'newer-version';

export type ParseResult =
  { ok: true; document: ProjectDocument } | { ok: false; reason: ParseFailure; detail: string };

/** Valida un documento almacenado. Lo guardado es entrada no fiable, también en local. */
export function parseProjectDocument(input: unknown): ParseResult {
  const version = readVersion(input);
  if (version !== undefined && version > SCHEMA_VERSION) {
    // Abrirlo podría descartar datos que esta versión no conoce.
    return { ok: false, reason: 'newer-version', detail: `schemaVersion ${version}` };
  }
  // Cuando exista la versión 2, las migraciones se aplican aquí antes de validar.
  const result = projectDocumentSchema.safeParse(input);
  if (result.success) return { ok: true, document: result.data };
  const detail = result.error.issues
    .map((issue) => `${issue.path.join('.') || '(raíz)'}: ${issue.message}`)
    .join('; ');
  return { ok: false, reason: 'invalid', detail };
}

function readVersion(input: unknown): number | undefined {
  if (typeof input !== 'object' || input === null || !('schemaVersion' in input)) return undefined;
  return typeof input.schemaVersion === 'number' ? input.schemaVersion : undefined;
}
