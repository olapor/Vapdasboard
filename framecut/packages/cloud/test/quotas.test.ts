import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createObjectKey } from '../src';
import { outcomes, socket, TestDatabase } from './postgres/database';

const MIB = 1024 ** 2;
const MEDIA = { kind: 'image' as const, bytes: 10, width: 1, height: 1 };

describe.skipIf(!socket)('cuotas y consumo', () => {
  let db: TestDatabase;
  let ana: string;
  let project: string;
  beforeAll(async () => {
    db = await TestDatabase.create();
  });
  afterAll(() => db.close());
  beforeEach(async () => {
    await db.owner.query('delete from public.assets');
    ana = await db.signUp();
    project = (await db.newProject(ana)).id;
  });

  const reserve = (bytes: number, assetId: string = randomUUID()) =>
    db.server.reserveUpload({
      ...{ ownerId: ana, projectId: project, assetId, name: 'a.mp4', bytes },
      key: createObjectKey('originals'),
    });
  const usage = async () => (await db.server.usage(ana)).usage;
  const ledger = async () => {
    const { rows } = await db.owner.query<{ total: number }>(
      `select coalesce(sum(amount), 0)::bigint as total from public.usage_ledger
       where owner_id = $1 and kind = 'storage_bytes'`,
      [ana],
    );
    return rows[0]?.total;
  };

  describe('almacenamiento', () => {
    it('reservas simultáneas no superan el límite', async () => {
      // El plan gratuito tiene 2048 MiB: caben cuatro de 500.
      const results = await outcomes(Array.from({ length: 10 }, () => reserve(500 * MIB)));
      expect(results.filter((result) => result === 'ok')).toHaveLength(4);
      expect(results.filter((result) => result === 'storage_quota_exceeded')).toHaveLength(6);
      expect((await usage()).storageBytes).toBe(2000 * MIB);
      expect(await ledger()).toBe(2000 * MIB);
      await reserve(48 * MIB);
      await expect(reserve(1)).rejects.toMatchObject({ status: 403 });
    });

    it('un archivo mayor que el máximo del plan no entra aunque quepa', async () => {
      await expect(reserve(501 * MIB)).rejects.toMatchObject({ code: 'file_too_large' });
      await db.subscribe(ana, 'creator');
      await reserve(501 * MIB);
    });

    it('repetir la reserva del mismo archivo no lo cuenta dos veces', async () => {
      const id = randomUUID();
      const keys = await Promise.all(Array.from({ length: 5 }, () => reserve(MIB, id)));
      expect(new Set(keys.map(({ key }) => key)).size).toBe(1);
      expect((await usage()).storageBytes).toBe(MIB);
      await expect(reserve(2 * MIB, id)).rejects.toThrow('asset_mismatch');
    });

    it('una subida abandonada devuelve su espacio y deja el objeto en la cola de borrado', async () => {
      const [abandoned, current] = [randomUUID(), randomUUID()];
      const { key } = await reserve(MIB, abandoned);
      await db.server.startUpload(ana, abandoned, 'subida-1');
      await reserve(MIB, current);
      expect(await db.server.expireUploads()).toBe(0);
      await db.owner.query(
        `update public.assets set upload_expires_at = now() - interval '1 second' where id = $1`,
        [abandoned],
      );
      expect(await db.server.expireUploads()).toBe(1);
      expect((await usage()).storageBytes).toBe(MIB);
      expect(await ledger()).toBe(MIB);
      expect(await db.server.readAsset(ana, abandoned)).toBeUndefined();
      expect(await db.server.claimDeletions(100)).toContainEqual({ key, uploadId: 'subida-1' });
    });

    it('un archivo ya subido no caduca ni se cancela', async () => {
      const id = randomUUID();
      await reserve(MIB, id);
      await db.server.startUpload(ana, id, 's');
      await db.server.finishUpload(ana, id);
      await db.owner.query(`update public.assets set upload_expires_at = '2000-01-01'`);
      expect(await db.server.expireUploads()).toBe(0);
      expect(await db.server.cancelUpload(ana, id)).toBe(false);
    });

    it('un archivo rechazado no ocupa, y se puede volver a intentar', async () => {
      const id = randomUUID();
      const { key } = await reserve(MIB, id);
      await db.server.startUpload(ana, id, 's');
      await db.server.finishUpload(ana, id);
      const task = await db.server.claimValidation(60);
      if (!task) throw new Error('Tenía que haber trabajo');
      expect(await db.server.rejectAsset(task, 'damaged')).toBe(true);
      expect((await usage()).storageBytes).toBe(0);
      expect(await db.count('storage_deletions', 'r2_key = $1', [key])).toBe(1);

      const again = await reserve(MIB, id);
      expect(again).toMatchObject({ status: 'reserved', uploadId: null });
      expect(again.key).not.toBe(key);
      expect((await usage()).storageBytes).toBe(MIB);
      expect(await ledger()).toBe(MIB);
    });

    it('limita las subidas abiertas, que la cuota en bytes no frenaría', async () => {
      await db.owner.query(
        `insert into public.assets (owner_id, id, name, bytes, r2_key)
         select $1, gen_random_uuid(), 'a', 1, 'originals/' || gen_random_uuid()
         from generate_series(1, 100)`,
        [ana],
      );
      await expect(reserve(1)).rejects.toMatchObject({ code: 'too_many_uploads', status: 429 });
    });
  });

  describe('análisis', () => {
    const submit = async () => {
      const id = randomUUID();
      await reserve(10, id);
      await db.server.startUpload(ana, id, 's');
      await db.server.finishUpload(ana, id);
      return id;
    };
    const expireLeases = () =>
      db.owner.query(`update public.assets set lease_until = now() - interval '1 second'`);

    it('dos procesos no reciben el mismo archivo', async () => {
      const ids = [await submit(), await submit()];
      const tasks = await Promise.all([1, 2, 3].map(() => db.server.claimValidation(60)));
      const claimed = tasks.flatMap((task) => (task ? [task.assetId] : []));
      expect(claimed.sort()).toEqual(ids.sort());
    });

    it('un proceso que perdió la reserva ya no puede dar el resultado', async () => {
      const id = await submit();
      const slow = await db.server.claimValidation(60);
      await expireLeases();
      const fast = await db.server.claimValidation(60);
      if (!slow || !fast) throw new Error('Tenía que haber trabajo');
      const result = { contentType: 'image/png', sha256: 'b'.repeat(64), media: MEDIA };
      expect(await db.server.rejectAsset(slow, 'damaged')).toBe(false);
      expect(await db.server.acceptAsset(fast, result)).toBe(true);
      expect((await db.server.readAsset(ana, id))?.status).toBe('ready');
    });

    it('un archivo que siempre hace caer al proceso acaba rechazado', async () => {
      const id = await submit();
      for (let attempt = 1; attempt <= 5; attempt += 1) {
        expect((await db.server.claimValidation(60))?.attempt).toBe(attempt);
        await expireLeases();
      }
      expect(await db.server.claimValidation(60)).toBeUndefined();
      expect((await db.server.readAsset(ana, id))?.status).toBe('rejected');
    });
  });

  describe('minutos de render', () => {
    const job = () => randomUUID();

    it('reservas simultáneas no superan los del mes', async () => {
      // El plan gratuito tiene 600 segundos.
      const results = await outcomes(
        Array.from({ length: 8 }, () => db.server.reserveRender(ana, job(), 200)),
      );
      expect(results.filter((result) => result === 'ok')).toHaveLength(3);
      expect(results.filter((result) => result === 'render_quota_exceeded')).toHaveLength(5);
      expect((await usage()).renderSeconds).toBe(600);
    });

    it('un trabajo se cobra una vez, y nunca más de lo reservado', async () => {
      const [first, second, third] = [job(), job(), job()];
      await db.server.reserveRender(ana, first, 100);
      await db.server.reserveRender(ana, first, 100);
      expect(await db.server.settleRender(ana, first, 60)).toBe(true);
      expect(await db.server.settleRender(ana, first, 10)).toBe(false);
      expect(await db.server.releaseRender(ana, first)).toBe(false);
      expect((await usage()).renderSeconds).toBe(60);

      await db.server.reserveRender(ana, second, 100);
      await db.server.settleRender(ana, second, 500);
      expect((await usage()).renderSeconds).toBe(160);

      await db.server.reserveRender(ana, third, 100);
      const closes = await Promise.all([1, 2, 3].map(() => db.server.releaseRender(ana, third)));
      expect(closes.filter(Boolean)).toHaveLength(1);
      expect((await usage()).renderSeconds).toBe(160);
      expect(await db.server.releaseRender(ana, job())).toBe(false);
    });

    it('cada mes empieza de cero, y una devolución va al mes de su reserva', async () => {
      const last = job();
      await db.owner.query(
        `insert into public.usage_ledger (owner_id, kind, reason, amount, reference, period)
         values ($1, 'render_seconds', 'reserve', 600, $2, '2020-01-01')`,
        [ana, last],
      );
      expect((await usage()).renderSeconds).toBe(0);
      await db.server.reserveRender(ana, job(), 600);
      await db.server.releaseRender(ana, last);
      expect((await usage()).renderSeconds).toBe(600);
      expect(await db.count('usage_ledger', `owner_id = $1 and period = '2020-01-01'`, [ana])).toBe(
        2,
      );
    });

    it('rechaza una exportación más larga de lo que permite el plan', async () => {
      await expect(db.server.reserveRender(ana, job(), 601)).rejects.toThrow('export_too_long');
    });
  });

  it('el libro de consumo no se puede corregir, ni siquiera con el dueño de la tabla', async () => {
    await db.server.reserveRender(ana, randomUUID(), 10);
    for (const sql of [
      'update public.usage_ledger set amount = 1',
      'delete from public.usage_ledger',
      'truncate public.usage_ledger',
    ]) {
      await expect(db.owner.query(sql), sql).rejects.toThrow('ledger_is_append_only');
    }
  });

  describe('borrar la cuenta', () => {
    it('no deja nada suyo salvo la cola de objetos por borrar', async () => {
      const id = randomUUID();
      const { key } = await reserve(MIB, id);
      await db.server.startUpload(ana, id, 's');
      await db.server.finishUpload(ana, id);
      const task = await db.server.claimValidation(60);
      if (!task) throw new Error('Tenía que haber trabajo');
      await db.server.acceptAsset(task, {
        ...{ contentType: 'image/png', sha256: 'c'.repeat(64), media: MEDIA },
      });
      const variant = createObjectKey('variants');
      await db.server.saveVariant({
        ...{ ownerId: ana, assetId: id, kind: 'proxy', key: variant, bytes: 5 },
      });
      await db.server.reserveRender(ana, randomUUID(), 10);
      await db.subscribe(ana, 'pro', 'canceled');

      await db.deleteAccount(ana);
      const { rows } = await db.owner.query<{ name: string; column: string }>(
        `select table_name as name, column_name as column from information_schema.columns
         where table_schema = 'public' and column_name in ('owner_id', 'user_id')`,
      );
      expect(rows.length).toBeGreaterThan(8);
      for (const { name, column } of rows) {
        expect(await db.count(name, `${column} = $1`, [ana]), name).toBe(0);
      }
      expect(await db.count('storage_deletions', 'r2_key in ($1, $2)', [key, variant])).toBe(2);
    });

    it('se niega mientras haya una suscripción que seguiría cobrándose', async () => {
      await db.subscribe(ana, 'pro');
      await expect(db.deleteAccount(ana)).rejects.toThrow('subscription_still_active');
      expect(await db.count('projects', 'owner_id = $1', [ana])).toBe(1);
    });
  });
});
