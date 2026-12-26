import { z } from 'zod';
import { readJson, reply, withAccount } from '@/server/api';
import { callAsUser, checkDocument, listProjects, MAX_DOCUMENT_BYTES } from '@/server/projects';

export const GET = (request: Request) =>
  withAccount(request, async () => reply({ projects: await listProjects() }));

export const POST = (request: Request) =>
  withAccount(request, async () => {
    const schema = z.strictObject({ document: z.unknown() });
    const { document } = await readJson(request, schema, MAX_DOCUMENT_BYTES);
    const revision = await callAsUser('create_project', { p_document: checkDocument(document) });
    return reply({ revision }, 201);
  });
