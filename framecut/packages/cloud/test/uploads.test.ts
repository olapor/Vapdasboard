import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createObjectStorage, createUploadService } from '../src';
import { runMaintenance, StorageError, validateNextUpload } from '../src';
import type { ObjectStorage, UploadService } from '../src';
import { createFfprobe } from '../src/media/ffprobe';
import { socket, TestDatabase } from './postgres/database';
import { startS3Double } from './s3-double';

const MIB = 1024 ** 2;

/** Envía el tamaño que se le diga, cosa que `fetch` no permite. */
const put = (url: string, body: Buffer, headers: Record<string, string> = {}) =>
  new Promise<{ status: number; etag: string }>((done, fail) => {
    const request = httpRequest(url, { method: 'PUT', headers }, (response) => {
      response.resume();
      done({ status: response.statusCode ?? 0, etag: String(response.headers.etag) });
    });
    request.on('error', fail);
    request.end(body);
  });

describe.skipIf(!socket || !inject('ffprobe'))(
  'subida completa: base de datos, R2 y análisis',
  () => {
    let folder: string;
    let db: TestDatabase;
    let bucket: Awaited<ReturnType<typeof startS3Double>>;
    let storage: ObjectStorage;
    let uploads: UploadService;
    let ana: string;
    let projectId: string;
    let video: Buffer;

    beforeAll(async () => {
      folder = mkdtempSync(join(tmpdir(), 'framecut-subidas-'));
      db = await TestDatabase.create();
      bucket = await startS3Double();
      storage = createObjectStorage({ config: bucket.config, fetch, now: () => new Date() });
      uploads = createUploadService({ database: db.server, storage });
      // Con ruido y sin comprimir apenas, para que ocupe más de una parte.
      const recipe =
        '-v error -f lavfi -i testsrc2=s=1280x720:d=2,noise=alls=80:allf=t -c:v libx264 -preset ultrafast ' +
        '-b:v 90M -minrate 90M -maxrate 90M -bufsize 90M -pix_fmt yuv420p -movflags frag_keyframe -f mp4 pipe:1';
      video = execFileSync('ffmpeg', recipe.split(' '), { maxBuffer: 200 * MIB });
      expect(video.length).toBeGreaterThan(16 * MIB);
    });
    afterAll(async () => {
      await db.close();
      await bucket.close();
      rmSync(folder, { recursive: true });
    });
    beforeEach(async () => {
      ana = await db.signUp();
      projectId = (await db.newProject(ana)).id;
    });

    const begin = (assetId: string, bytes: number) =>
      uploads.begin(ana, { projectId, assetId, name: 'mi vídeo.mp4', bytes });
    const sendParts = async (assetId: string, file: Buffer) => {
      const count = Math.ceil(file.length / (16 * MIB));
      const numbers = Array.from({ length: count }, (_, index) => index + 1);
      const signed = await uploads.signParts(ana, assetId, numbers);
      let offset = 0;
      return Promise.all(
        signed.map(async ({ partNumber, bytes, url }) => {
          const chunk = file.subarray(offset, (offset += bytes));
          const { status, etag } = await put(url, chunk);
          expect(status).toBe(200);
          return { partNumber, etag };
        }),
      );
    };
    const analyse = () =>
      validateNextUpload({
        ...{ database: db.server, storage, probe: createFfprobe(), fetch, directory: folder },
      });

    it('un vídeo de varias partes llega, se comprueba y se puede descargar', async () => {
      const assetId = randomUUID();
      const plan = await begin(assetId, video.length);
      expect(plan).toMatchObject({ status: 'uploading', partBytes: 16 * MIB });
      const parts = await sendParts(assetId, video);
      expect(parts.length).toBeGreaterThan(1);
      expect(await uploads.complete(ana, assetId, [...parts].reverse())).toBe('processing');
      // Repetir el cierre, como haría un cliente que perdió la respuesta, no rompe nada.
      expect(await uploads.complete(ana, assetId, parts)).toBe('processing');
      await expect(uploads.signDownload(ana, assetId)).rejects.toThrow('asset_not_ready');

      expect(await analyse()).toMatchObject({ ok: true, media: { kind: 'video', width: 1280 } });
      expect(readdirSync(folder)).toEqual([]);
      const response = await fetch(await uploads.signDownload(ana, assetId));
      expect(response.headers.get('content-type')).toBe('video/mp4');
      expect(Buffer.from(await response.arrayBuffer()).equals(video)).toBe(true);
      const { rows } = await db.owner.query('select sha256 from public.assets where id = $1', [
        assetId,
      ]);
      expect(rows).toEqual([{ sha256: createHash('sha256').update(video).digest('hex') }]);
      expect(await begin(assetId, video.length)).toEqual({ status: 'ready' });

      const other = await db.signUp();
      await expect(uploads.signDownload(other, assetId)).rejects.toThrow('asset_not_found');
      await expect(uploads.signParts(other, assetId, [1])).rejects.toThrow('asset_not_found');
    });

    it('la firma fija la parte, su tamaño y la operación', async () => {
      const assetId = randomUUID();
      await begin(assetId, 100);
      const [part] = await uploads.signParts(ana, assetId, [1]);
      if (!part) throw new Error('Tenía que haber una parte');
      expect((await put(part.url, Buffer.alloc(101))).status).toBe(403);
      expect((await put(part.url, Buffer.alloc(99))).status).toBe(403);
      expect(
        (await put(part.url.replace('partNumber=1', 'partNumber=2'), Buffer.alloc(100))).status,
      ).toBe(403);
      expect((await fetch(part.url, { method: 'DELETE' })).status).toBe(403);
      expect((await put(part.url, Buffer.alloc(100))).status).toBe(200);
      for (const numbers of [[0], [2], [1.5], [], Array.from({ length: 33 }, () => 1)]) {
        await expect(uploads.signParts(ana, assetId, numbers)).rejects.toThrow('invalid_parts');
      }
    });

    it('una URL de subida simple fija además el tipo', async () => {
      const url = storage.signUpload({ key: 'variants/x', bytes: 3, contentType: 'image/webp' });
      const body = Buffer.from('abc');
      expect((await put(url, body, { 'content-type': 'text/html' })).status).toBe(403);
      expect((await put(url, body, { 'content-type': 'image/webp' })).status).toBe(200);
    });

    it('las URL caducan', async () => {
      const past = createObjectStorage({
        ...{ config: bucket.config, fetch, now: () => new Date(Date.now() - 20 * 60 * 1000) },
      });
      bucket.objects.set('originals/x', Buffer.from('abc'));
      const download = { key: 'originals/x', contentType: 'video/mp4' };
      expect((await fetch(past.signDownload(download))).status).toBe(403);
      expect((await fetch(storage.signDownload(download))).status).toBe(200);
    });

    it('nada del usuario aparece en la clave, y el nombre solo en la descarga', async () => {
      const assetId = randomUUID();
      await begin(assetId, 1);
      const asset = await db.server.readAsset(ana, assetId);
      expect(asset?.key).toMatch(/^originals\/[0-9a-f-]{36}$/);
      expect(asset?.key).not.toContain(assetId);
      const url = storage.signDownload({
        ...{ key: asset?.key ?? '', contentType: 'video/mp4', fileName: 'mi "vídeo"\r\n(1).mp4' },
      });
      expect(new URL(url).searchParams.get('response-content-disposition')).toBe(
        "attachment; filename*=UTF-8''mi%20%22v%C3%ADdeo%22%0D%0A_1_.mp4",
      );
    });

    it('dos peticiones simultáneas abren una sola subida', async () => {
      const assetId = randomUUID();
      const before = bucket.uploads.size;
      const plans = await Promise.all([begin(assetId, 10), begin(assetId, 10), begin(assetId, 10)]);
      expect(plans.every(({ status }) => status === 'uploading')).toBe(true);
      expect(bucket.uploads.size).toBe(before + 1);
    });

    it('un archivo que no es lo que dice se rechaza y se borra', async () => {
      const assetId = randomUUID();
      const page = Buffer.from('<html><script>alert(1)</script></html>');
      await begin(assetId, page.length);
      await uploads.complete(ana, assetId, await sendParts(assetId, page));
      expect(await analyse()).toEqual({ ok: false, reason: 'unsupported-format' });
      await expect(uploads.signDownload(ana, assetId)).rejects.toThrow('asset_not_ready');
      const objects = bucket.objects.size;
      const report = await runMaintenance({ database: db.server, storage });
      expect(report).toMatchObject({ failures: [] });
      expect(bucket.objects.size).toBe(objects - report.deletedObjects);
      expect(await db.count('storage_deletions')).toBe(0);
    });

    it('cancelar inutiliza las URL ya entregadas y libera el espacio', async () => {
      const assetId = randomUUID();
      await begin(assetId, 100);
      const [part] = await uploads.signParts(ana, assetId, [1]);
      expect(await uploads.cancel(ana, assetId)).toBe(true);
      await runMaintenance({ database: db.server, storage });
      expect((await put(part?.url ?? '', Buffer.alloc(100))).status).toBe(404);
      expect((await db.server.usage(ana)).usage.storageBytes).toBe(0);
    });

    it('no cierra una subida a la que le faltan partes', async () => {
      const assetId = randomUUID();
      await begin(assetId, 100);
      await expect(uploads.complete(ana, assetId, [])).rejects.toThrow('invalid_parts');
      const unsent = [{ partNumber: 1, etag: 'abc' }];
      await expect(uploads.complete(ana, assetId, unsent)).rejects.toThrow(StorageError);
      const injected = [{ partNumber: 1, etag: '</ETag><x>' }];
      await expect(uploads.complete(ana, assetId, injected)).rejects.toThrow('ETag');
    });

    it('si R2 falla al borrar, el objeto sigue en la cola', async () => {
      const assetId = randomUUID();
      await begin(assetId, 100);
      await uploads.cancel(ana, assetId);
      const broken = createObjectStorage({
        ...{ config: { ...bucket.config, secretAccessKey: 'otro' }, fetch, now: () => new Date() },
      });
      const report = await runMaintenance({ database: db.server, storage: broken });
      expect(report.failures).toHaveLength(1);
      expect(String(report.failures[0])).not.toContain('http');
      expect(await db.count('storage_deletions')).toBe(1);
      expect(await db.server.claimDeletions(10)).toEqual([]);
    });
  },
);
