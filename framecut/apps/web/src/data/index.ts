import { createIndexedDbRepository } from './indexeddb-repository';
import type { ProjectRepository } from './project-repository';

/** Repositorio en uso. La conexión se abre con la primera operación, no al importar. */
export const projectRepository: ProjectRepository = createIndexedDbRepository();

export type { ProjectRepository, ProjectSummary } from './project-repository';
export { RevisionConflictError } from './project-repository';
