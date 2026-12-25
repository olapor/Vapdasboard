import { createConnection } from './database';
import { createIndexedDbRepository } from './indexeddb-repository';
import { createMediaStore } from './media-store';
import type { MediaStore } from './media-store';
import type { ProjectRepository } from './project-repository';

const connect = createConnection();

export const projectRepository: ProjectRepository = createIndexedDbRepository(connect);
export const mediaStore: MediaStore = createMediaStore(connect);

export type { MediaRecord, MediaStore } from './media-store';
export type { ProjectRepository, ProjectSummary } from './project-repository';
export { RevisionConflictError } from './project-repository';
