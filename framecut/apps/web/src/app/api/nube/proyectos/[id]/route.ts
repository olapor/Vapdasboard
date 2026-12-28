import { z } from 'zod';
import { readId, readJson, reply, withAccount } from '@/server/api';
import { afterCleanup } from '@/server/maintenance';
import { callAsUser, checkDocument, loadProject, MAX_DOCUMENT_BYTES } from '@/server/projects';

type Context = RouteContext<'/api/nube/proyectos/[id]'>;

export const GET = (request: Request, { params }: Context) =>
  withAccount(request, async () => reply(await loadProject(readId((await params).id))));

export const PUT = (request: Request, { params }: Context) =>
  withAccount(request, async () => {
    const id = readId((await params).id);
    const schema = z.strictObject({ document: z.unknown(), revision: z.int().positive() });
    const { document, revision } = await readJson(request, schema, MAX_DOCUMENT_BYTES);
    const saved = await callAsUser('save_project', {
      p_document: checkDocument(document, id),
      p_expected_revision: revision,
    });
    return reply({ revision: saved });
  });

export const DELETE = (request: Request, { params }: Context) =>
  withAccount(request, async () => {
    await callAsUser('delete_project', { p_project: readId((await params).id) });
    afterCleanup();
    return reply({});
  });
