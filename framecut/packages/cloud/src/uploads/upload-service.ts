import { z } from 'zod';
import type { CloudDatabase, StoredAsset } from '../database/cloud-database';
import { CloudError } from '../database/rpc';
import { PART_BYTES, partCount, partSize } from '../storage/multipart';
import type { UploadedPart } from '../storage/multipart';
import { createObjectKey } from '../storage/object-key';
import type { ObjectStorage } from '../storage/object-storage';

/** El cliente pide más URL según avanza: así ninguna vale más tiempo del necesario. */
export const MAX_PARTS_PER_REQUEST = 32;

export const uploadRequestSchema = z.strictObject({
  projectId: z.uuid(),
  assetId: z.uuid(),
  name: z.string().trim().min(1).max(255),
  bytes: z.int().positive(),
});
export type UploadRequest = z.infer<typeof uploadRequestSchema>;

export type UploadPlan =
  | { status: 'uploading'; partBytes: number; parts: number }
  /** Ya se subió antes, quizá desde otro proyecto. No hay nada que enviar. */
  | { status: 'processing' | 'ready' };

export interface UploadServiceDependencies {
  database: CloudDatabase;
  storage: ObjectStorage;
}

/**
 * Subidas de los usuarios. `ownerId` es siempre el de la sesión comprobada en el servidor.
 *
 * Todas son multiparte, también las pequeñas: cancelar la subida deja sin efecto las URL ya entregadas,
 * mientras que con una subida simple se podría escribir el objeto después de haberlo borrado.
 */
export function createUploadService({ database, storage }: UploadServiceDependencies) {
  async function open(ownerId: string, assetId: string, key: string) {
    const uploadId = await storage.createUpload(key);
    const asset = await database.startUpload(ownerId, assetId, uploadId);
    // Otra petición simultánea la abrió antes, o el usuario la canceló mientras tanto.
    if (asset?.uploadId !== uploadId) await storage.abortUpload(key, uploadId);
    return asset;
  }

  async function requireUpload(ownerId: string, assetId: string) {
    const asset = await database.readAsset(ownerId, assetId);
    if (!asset) throw new CloudError('asset_not_found', 404);
    if (asset.status !== 'uploading' || asset.uploadId === null) {
      throw new CloudError('upload_not_open', 409);
    }
    return { ...asset, uploadId: asset.uploadId };
  }

  return {
    async begin(ownerId: string, request: UploadRequest): Promise<UploadPlan> {
      let asset: StoredAsset | undefined = await database.reserveUpload({
        ownerId,
        ...uploadRequestSchema.parse(request),
        key: createObjectKey('originals'),
      });
      if (asset.status === 'reserved') asset = await open(ownerId, request.assetId, asset.key);
      switch (asset?.status) {
        case 'uploading':
          return { status: 'uploading', partBytes: PART_BYTES, parts: partCount(asset.bytes) };
        case 'processing':
        case 'ready':
          return { status: asset.status };
        default:
          throw new CloudError('upload_not_open', 409);
      }
    },

    /** Una URL por parte. Cada una solo acepta esa parte, con su tamaño exacto. */
    async signParts(ownerId: string, assetId: string, partNumbers: readonly number[]) {
      const asset = await requireUpload(ownerId, assetId);
      const invalid = partNumbers.some(
        (part) => !Number.isInteger(part) || part < 1 || part > partCount(asset.bytes),
      );
      if (invalid || partNumbers.length === 0 || partNumbers.length > MAX_PARTS_PER_REQUEST) {
        throw new CloudError('invalid_parts', 422);
      }
      return partNumbers.map((partNumber) => {
        const bytes = partSize(asset.bytes, partNumber);
        const { key, uploadId } = asset;
        return { partNumber, bytes, url: storage.signPart({ key, uploadId, partNumber, bytes }) };
      });
    },

    /** Cierra la subida y pone el archivo a la espera de análisis. Se puede repetir. */
    async complete(ownerId: string, assetId: string, parts: readonly UploadedPart[]) {
      const current = await database.readAsset(ownerId, assetId);
      if (current?.status === 'processing' || current?.status === 'ready') return current.status;
      const { key, uploadId, bytes } = await requireUpload(ownerId, assetId);
      const ordered = [...parts].sort((a, b) => a.partNumber - b.partNumber);
      if (
        ordered.length !== partCount(bytes) ||
        ordered.some((part, index) => part.partNumber !== index + 1)
      ) {
        throw new CloudError('invalid_parts', 422);
      }
      // Si ya no existe puede ser que una petición anterior la completara: lo aclara el tamaño.
      await storage.completeUpload(key, uploadId, ordered);
      const size = await storage.size(key);
      if (size !== bytes) {
        await database.cancelUpload(ownerId, assetId);
        throw new CloudError('upload_incomplete', 409);
      }
      const finished = await database.finishUpload(ownerId, assetId);
      if (!finished) throw new CloudError('asset_not_found', 404);
      return finished.status;
    },

    /** Libera el espacio reservado. El borrado en R2 lo hace el mantenimiento. */
    cancel: (ownerId: string, assetId: string) => database.cancelUpload(ownerId, assetId),

    /** URL de lectura de un archivo comprobado. Con `download`, el navegador lo guarda con su nombre. */
    async signDownload(ownerId: string, assetId: string, { download = false } = {}) {
      const asset = await database.readAsset(ownerId, assetId);
      if (!asset) throw new CloudError('asset_not_found', 404);
      if (asset.status !== 'ready' || !asset.contentType) {
        throw new CloudError('asset_not_ready', 409);
      }
      const { key, contentType, name } = asset;
      return storage.signDownload({ key, contentType, ...(download ? { fileName: name } : {}) });
    },
  };
}

export type UploadService = ReturnType<typeof createUploadService>;
