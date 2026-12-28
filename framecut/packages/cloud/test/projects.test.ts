import { randomUUID } from 'node:crypto';
import { parseProjectDocument } from '@framecut/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newDocument, outcomes, socket, TestDatabase } from './postgres/database';

describe.skipIf(!socket)('proyectos en la nube', () => {
  let db: TestDatabase;
  let ana: string;
  beforeAll(async () => {
    db = await TestDatabase.create();
  });
  afterAll(() => db.close());

  const stored = async (id: string) => {
    const [row] = await db
      .user(ana)
      .query('select revision, document from project_documents where project_id = $1', [id]);
    return row;
  };

  it('crea, lista, abre, guarda y borra como el almacén local', async () => {
    ana = await db.signUp();
    const document = await db.newProject(ana);
    expect(await stored(document.id)).toEqual({ revision: 1, document });

    const renamed = { ...document, name: 'Final' };
    expect(await db.user(ana).save(renamed, 1)).toBe(2);
    const opened = await stored(document.id);
    expect(parseProjectDocument(opened?.['document'])).toEqual({ ok: true, document: renamed });
    const [summary] = await db.user(ana).query('select * from projects');
    expect(summary).toMatchObject({ name: 'Final', width: 1920, height: 1080, frame_rate_num: 25 });

    await db.user(ana).removeProject(document.id);
    await db.user(ana).removeProject(document.id);
    expect(await stored(document.id)).toBeUndefined();
  });

  it('no sobrescribe una revisión más nueva ni recrea un proyecto borrado', async () => {
    ana = await db.signUp();
    const document = await db.newProject(ana);
    await db.user(ana).save(document, 1);
    for (const revision of [1, 3, 0]) {
      await expect(db.user(ana).save(document, revision)).rejects.toMatchObject({
        code: 'revision_conflict',
        status: 409,
      });
    }
    await expect(db.user(ana).create(document)).rejects.toThrow('project_exists');
    await db.user(ana).removeProject(document.id);
    await expect(db.user(ana).save(document, 2)).rejects.toThrow('revision_conflict');
  });

  it('de muchos guardados simultáneos con la misma revisión gana uno', async () => {
    ana = await db.signUp();
    const document = await db.newProject(ana);
    const attempts = Array.from({ length: 8 }, (_, index) => ({ ...document, name: `v${index}` }));
    const results = await outcomes(attempts.map((attempt) => db.user(ana).save(attempt, 1)));
    expect(results.filter((result) => result === 'ok')).toHaveLength(1);
    expect(results.filter((result) => result === 'revision_conflict')).toHaveLength(7);
    const winner = attempts[results.indexOf('ok')];
    expect(await stored(document.id)).toEqual({ revision: 2, document: winner });
  });

  it('rechaza documentos inservibles sin dejar nada a medias', async () => {
    ana = await db.signUp();
    const document = newDocument();
    const { settings } = document;
    const broken: Record<string, unknown>[] = [
      { ...document, id: 'no-es-un-uuid' },
      { ...document, id: undefined },
      { ...document, name: '  ' },
      { ...document, assets: [] },
      { ...document, tracks: {} },
      { ...document, settings: {} },
      { ...document, settings: { ...settings, width: 'ancho' } },
      { ...document, settings: { ...settings, width: 1e12 } },
    ];
    const call = db.caller('authenticated', ana);
    for (const candidate of [...broken, null, 7]) {
      const p_document = JSON.stringify(candidate);
      await expect(call('create_project', { p_document }), p_document).rejects.toMatchObject({
        code: 'invalid_document',
        status: 422,
      });
    }
    const padding = 'x'.repeat(9 * 1024 * 1024);
    await expect(call('create_project', { p_document: { ...document, padding } })).rejects.toThrow(
      'document_too_large',
    );
    expect(await db.count('projects', 'owner_id = $1', [ana])).toBe(0);
  });

  it('el límite de proyectos aguanta peticiones simultáneas', async () => {
    ana = await db.signUp();
    const results = await outcomes(
      Array.from({ length: 9 }, () => db.user(ana).create(newDocument())),
    );
    expect(results.filter((result) => result === 'ok')).toHaveLength(5);
    expect(results.filter((result) => result === 'project_limit_reached')).toHaveLength(4);
  });

  describe('versiones', () => {
    /** Simula el paso del tiempo entre dos guardados. */
    const age = (table: string, project: string, interval: string) =>
      db.owner.query(
        `update public.${table} set saved_at = saved_at - $2::interval where project_id = $1`,
        [project, interval],
      );
    const revisions = async (project: string) =>
      (
        await db
          .user(ana)
          .query('select revision from project_versions where project_id = $1 order by revision', [
            project,
          ])
      ).map(({ revision }) => revision);

    it('guarda una copia cada diez minutos de trabajo, no en cada cambio', async () => {
      ana = await db.signUp();
      const document = await db.newProject(ana);
      for (const revision of [1, 2, 3]) await db.user(ana).save(document, revision);
      expect(await revisions(document.id)).toEqual([1]);
      await age('project_versions', document.id, '11 minutes');
      await db.user(ana).save({ ...document, name: 'Cinco' }, 4);
      expect(await revisions(document.id)).toEqual([1, 4]);
    });

    it('conserva las diez últimas y una por día durante treinta días', async () => {
      ana = await db.signUp();
      const document = await db.newProject(ana);
      const { id } = document;
      // Dos al día durante cuarenta días, más las de hoy.
      await db.owner.query(
        `insert into public.project_versions
         select $1, $2, 1000 - day * 2 - half, '{}', date_trunc('day', now()) - day * interval '1 day' + half * interval '-1 hour' + interval '12 hours'
         from generate_series(1, 40) day, generate_series(0, 1) half`,
        [ana, id],
      );
      await db.owner.query(
        `update public.project_documents set revision = 2000, saved_at = now() where project_id = $1`,
        [id],
      );
      await db.user(ana).save(document, 2000);
      const { rows } = await db.owner.query<{ days: number; total: number }>(
        `select count(*) as total, count(distinct saved_at::date) as days
         from public.project_versions where project_id = $1 and saved_at > now() - interval '30 days'`,
        [id],
      );
      const all = await revisions(id);
      expect(all.slice(-10)).toEqual([990, 991, 992, 993, 994, 995, 996, 997, 998, 2000]);
      // Las antiguas, una por día y ninguna de más de treinta.
      expect(all).toHaveLength(rows[0]?.total ?? 0);
      expect(rows[0]?.days).toBeGreaterThanOrEqual(30);
      expect(all.length - (rows[0]?.days ?? 0)).toBeLessThanOrEqual(5);
    });
  });

  it('un archivo compartido sobrevive hasta que se borra el último proyecto', async () => {
    ana = await db.signUp();
    const assetId = randomUUID();
    const first = await db.newProject(ana);
    const key = `originals/${randomUUID()}`;
    await db.server.reserveUpload({
      ...{ ownerId: ana, projectId: first.id, assetId, name: 'a', bytes: 10 },
      key,
    });
    const copy = await db.newProject(ana, [assetId]);
    await expect(db.user(ana).removeAsset(assetId)).rejects.toThrow('asset_in_use');

    await db.user(ana).removeProject(first.id);
    expect(await db.count('assets', 'id = $1', [assetId])).toBe(1);
    await db.user(ana).removeProject(copy.id);
    expect(await db.count('assets', 'id = $1', [assetId])).toBe(0);
    expect(await db.count('storage_deletions', 'r2_key = $1', [key])).toBe(1);
  });

  it('borrar un proyecto y guardar otro que usa el mismo archivo no lo deja roto', async () => {
    ana = await db.signUp();
    for (let round = 0; round < 10; round += 1) {
      const assetId = randomUUID();
      const first = await db.newProject(ana);
      const second = await db.newProject(ana);
      await db.server.reserveUpload({
        ...{ ownerId: ana, projectId: first.id, assetId, name: 'a', bytes: 10 },
        key: `originals/${randomUUID()}`,
      });
      const using = { ...newDocument([assetId]), id: second.id };
      await Promise.all([db.user(ana).removeProject(first.id), db.user(ana).save(using, 1)]);
      const assets = await db.count('assets', 'id = $1', [assetId]);
      const links = await db.count('project_assets', 'asset_id = $1', [assetId]);
      expect(links).toBe(assets);
      await db.user(ana).removeProject(second.id);
      expect(await db.count('assets', 'id = $1', [assetId])).toBe(0);
    }
  });
});
