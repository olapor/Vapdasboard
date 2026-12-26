import type { FrameRate, ParseFailure, ProjectDocument } from '@framecut/core';

/** Lo necesario para listar proyectos sin cargar sus documentos. */
export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: string;
  width: number;
  height: number;
  frameRate: FrameRate;
  background: string;
}

export type LoadResult =
  | { status: 'ok'; document: ProjectDocument; revision: number }
  | { status: 'not-found' }
  | { status: 'unreadable'; reason: ParseFailure };

/**
 * Contrato de almacenamiento de proyectos. Hoy lo cumple IndexedDB; en la Fase 7 lo cumplirá también
 * la nube, sin cambios en la interfaz.
 */
export interface ProjectRepository {
  /** Del más reciente al más antiguo. */
  list(): Promise<ProjectSummary[]>;
  create(document: ProjectDocument): Promise<void>;
  load(id: string): Promise<LoadResult>;
  /**
   * Guarda y devuelve la revisión nueva. Falla con `RevisionConflictError` si el proyecto cambió
   * desde `expectedRevision`: nunca sobrescribe en silencio.
   */
  save(document: ProjectDocument, expectedRevision: number): Promise<number>;
  remove(id: string): Promise<void>;
}

export class RevisionConflictError extends Error {
  constructor(id: string) {
    super(`El proyecto ${id} cambió o se eliminó desde que se abrió`);
    this.name = 'RevisionConflictError';
  }
}
