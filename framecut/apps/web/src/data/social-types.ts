import type { NetworkId, Privacy, PublicationStatus, PublishOptions } from '@framecut/cloud';

export type { NetworkId, Privacy, PublicationStatus, PublishOptions };

export interface SocialAccount {
  id: string;
  network: NetworkId;
  name: string;
}

/** Permiso para subir un vídeo, y solo ese. El navegador no lo puede leer: lo devuelve tal cual. */
export interface UploadTicket {
  ticket: string;
  /** Trozos en los que hay que mandarlo, en orden. El último byte va incluido. */
  chunks: { first: number; last: number }[];
  publicationId?: string;
}

export const TICKET_HEADER = 'x-framecut-subida';
