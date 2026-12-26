import 'server-only';
import { CloudError } from '@framecut/cloud';
import { parseProjectDocument } from '@framecut/core';
import type { ProjectDocument } from '@framecut/core';
import { z } from 'zod';
import type { CloudFile, CloudProject } from '@/data/cloud-types';
import { unwrap } from './api';
import { sessionClient } from './session';

/** Un poco más que el máximo de la base de datos, que es quien decide. */
export const MAX_DOCUMENT_BYTES = 9 * 1024 ** 2;

const COLUMNS =
  'id, name, width, height, frame_rate_num, frame_rate_den, background, created_at, updated_at, project_documents (revision)';

const rowSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    width: z.int(),
    height: z.int(),
    frame_rate_num: z.int(),
    frame_rate_den: z.int(),
    background: z.string(),
    created_at: z.string(),
    updated_at: z.string(),
    project_documents: z.object({ revision: z.int() }),
  })
  .transform((row): CloudProject => ({
    id: row.id,
    name: row.name,
    width: row.width,
    height: row.height,
    frameRate: { num: row.frame_rate_num, den: row.frame_rate_den },
    background: row.background,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    revision: row.project_documents.revision,
  }));

/** Repite la validación del editor: lo que se guarda aquí se abrirá después en otro dispositivo. */
export function checkDocument(value: unknown, id?: string): ProjectDocument {
  const parsed = parseProjectDocument(value);
  if (!parsed.ok || (id !== undefined && parsed.document.id !== id)) {
    throw new CloudError('invalid_document', 422);
  }
  return parsed.document;
}

export async function listProjects(): Promise<CloudProject[]> {
  const result = await (
    await sessionClient()
  )
    .from('projects')
    .select(COLUMNS)
    .order('updated_at', { ascending: false });
  return z.array(rowSchema).parse(unwrap(result));
}

export async function loadProject(id: string) {
  const client = await sessionClient();
  const project = unwrap(
    await client
      .from('project_documents')
      .select('revision, document')
      .eq('project_id', id)
      .maybeSingle(),
  );
  if (!project) throw new CloudError('project_not_found', 404);
  return z.object({ revision: z.int(), document: z.unknown() }).parse(project);
}

/** Lo que tiene en la nube cada archivo del proyecto. */
export async function listFiles(projectId: string): Promise<CloudFile[]> {
  const result = await (
    await sessionClient()
  )
    .from('project_assets')
    .select('assets (id, status)')
    .eq('project_id', projectId);
  const status = z.enum(['reserved', 'uploading', 'processing', 'ready', 'rejected']);
  return z
    .array(z.object({ assets: z.object({ id: z.string(), status }) }))
    .parse(unwrap(result))
    .map(({ assets }) => assets);
}

export async function callAsUser(name: string, args: Record<string, unknown>): Promise<unknown> {
  return unwrap(await (await sessionClient()).rpc(name, args));
}
