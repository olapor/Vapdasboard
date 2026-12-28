import { parseProjectDocument } from '@framecut/core';
import type { ParseFailure, ProjectDocument } from '@framecut/core';
import { z } from 'zod';
import { holdEditingLock } from './media-store';
import type { MediaStore } from './media-store';
import type { ProjectRepository } from './project-repository';

/*
 * Copia de un proyecto con sus archivos, en este orden:
 *   firma «FRAMECUT» · versión (4 bytes) · tamaño del índice (4 bytes) · índice JSON · archivos.
 * Los archivos van seguidos y sin comprimir (ya lo están). Así, crear o abrir una copia de varios
 * gigas no exige cargarla en memoria: el navegador lee cada trozo cuando hace falta.
 */
const MAGIC = new TextEncoder().encode('FRAMECUT');
const VERSION = 1;
const PREFIX_BYTES = MAGIC.length + 8;
const MAX_INDEX_BYTES = 64 * 1024 ** 2;

export const BACKUP_EXTENSION = 'framecut';

const partSchema = z.strictObject({ bytes: z.int().nonnegative(), type: z.string().max(100) });
const indexSchema = z.strictObject({
  document: z.unknown(),
  media: z.array(
    z.strictObject({
      id: z.string().min(1),
      file: partSchema,
      thumbnail: partSchema.nullable(),
      peaks: partSchema.nullable(),
    }),
  ),
});

export type BackupFailure = 'not-a-backup' | 'incomplete' | ParseFailure;

export class BackupError extends Error {
  constructor(readonly reason: BackupFailure) {
    super(`Copia no válida: ${reason}`);
    this.name = 'BackupError';
  }
}

/** Archivos del proyecto que ya no están en el dispositivo y no han podido incluirse. */
export interface Backup {
  blob: Blob;
  missing: string[];
}

export async function createBackup(
  document: ProjectDocument,
  mediaStore: MediaStore,
): Promise<Backup> {
  const parts: Blob[] = [];
  const missing: string[] = [];
  const add = (blob: Blob) => {
    parts.push(blob);
    return { bytes: blob.size, type: blob.type };
  };
  const media: z.infer<typeof indexSchema>['media'] = [];
  for (const asset of Object.values(document.assets)) {
    const record = await mediaStore.get(asset.id);
    if (!record) {
      missing.push(asset.name);
      continue;
    }
    media.push({
      id: asset.id,
      file: add(record.file),
      thumbnail: record.thumbnail && add(record.thumbnail),
      peaks: record.peaks && add(new Blob([new Uint8Array(record.peaks)])),
    });
  }
  const index = new TextEncoder().encode(JSON.stringify({ document, media }));
  const numbers = new DataView(new ArrayBuffer(8));
  numbers.setUint32(0, VERSION);
  numbers.setUint32(4, index.length);
  return {
    blob: new Blob([MAGIC, numbers.buffer, index, ...parts], { type: 'application/octet-stream' }),
    missing,
  };
}

/** Añade la copia como un proyecto nuevo: nunca sustituye a uno que ya exista. */
export async function restoreBackup(
  file: Blob,
  repository: ProjectRepository,
  mediaStore: MediaStore,
): Promise<ProjectDocument> {
  const { index, offset } = await readIndex(file);
  const parsed = parseProjectDocument(index.document);
  if (!parsed.ok) throw new BackupError(parsed.reason);

  // Identificadores nuevos: los del archivo no son de fiar y podrían pisar los de otro proyecto.
  const ids = new Map(Object.keys(parsed.document.assets).map((id) => [id, crypto.randomUUID()]));
  const document = withNewIds(parsed.document, ids);

  // Hasta que se guarda el documento, la limpieza vería estos archivos como sobrantes.
  const release = holdEditingLock();
  try {
    let position = offset;
    const take = (part: z.infer<typeof partSchema>) => {
      const blob = file.slice(position, position + part.bytes, safeType(part.type));
      position += part.bytes;
      return blob;
    };
    for (const entry of index.media) {
      const content = take(entry.file);
      const thumbnail = entry.thumbnail && take(entry.thumbnail);
      const peaks = entry.peaks && new Uint8Array(await take(entry.peaks).arrayBuffer());
      const id = ids.get(entry.id);
      if (id) await mediaStore.put({ id, file: content, thumbnail, peaks });
    }
    await repository.create(document);
  } finally {
    release();
  }
  return document;
}

async function readIndex(file: Blob) {
  const prefix = new Uint8Array(await file.slice(0, PREFIX_BYTES).arrayBuffer());
  if (prefix.length < PREFIX_BYTES || !MAGIC.every((byte, i) => prefix[i] === byte)) {
    throw new BackupError('not-a-backup');
  }
  const numbers = new DataView(prefix.buffer, MAGIC.length);
  if (numbers.getUint32(0) > VERSION) throw new BackupError('newer-version');
  const length = numbers.getUint32(4);
  const offset = PREFIX_BYTES + length;
  if (length > MAX_INDEX_BYTES) throw new BackupError('invalid');
  if (offset > file.size) throw new BackupError('incomplete');
  const index = indexSchema.safeParse(parseJson(await file.slice(PREFIX_BYTES, offset).text()));
  if (!index.success) throw new BackupError('invalid');
  const expected = index.data.media
    .flatMap((entry) => [entry.file, entry.thumbnail, entry.peaks])
    .reduce((total, part) => total + (part?.bytes ?? 0), offset);
  // Una descarga cortada se detecta antes de guardar nada.
  if (file.size !== expected) throw new BackupError('incomplete');
  return { index: index.data, offset };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

const safeType = (type: string) => (/^(video|audio|image)\/[\w.+-]+$/.test(type) ? type : '');

function withNewIds(source: ProjectDocument, ids: ReadonlyMap<string, string>): ProjectDocument {
  const renamed = (id: string) => ids.get(id) ?? id;
  return {
    ...source,
    id: crypto.randomUUID(),
    assets: Object.fromEntries(
      Object.entries(source.assets).map(([id, asset]) => [
        renamed(id),
        { ...asset, id: renamed(id) },
      ]),
    ),
    tracks: source.tracks.map((track) => ({
      ...track,
      clips: track.clips.map((clip) =>
        clip.kind === 'media' ? { ...clip, assetId: renamed(clip.assetId) } : clip,
      ),
    })),
  };
}
