import type { ProjectSummary } from './project-repository';

export interface CloudProject extends ProjectSummary {
  revision: number;
  /** Distingue un proyecto de otro con el mismo identificador creado después de borrar el primero. */
  createdAt: string;
}

export interface CloudFile {
  id: string;
  status: 'reserved' | 'uploading' | 'processing' | 'ready' | 'rejected';
}

/** Cuenta con la que la página cree estar trabajando. El servidor la compara con la de la sesión. */
export const ACCOUNT_HEADER = 'x-framecut-cuenta';
