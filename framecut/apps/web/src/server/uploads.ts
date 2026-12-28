import 'server-only';
import { createUploadService } from '@framecut/cloud';
import type { UploadService } from '@framecut/cloud';
import { serverDatabase, serverStorage } from './maintenance';

export function uploadService(): UploadService {
  const storage = serverStorage();
  if (!storage) throw new Error('El almacenamiento no está configurado');
  return createUploadService({ database: serverDatabase(), storage });
}
