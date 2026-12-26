import { createHash, createHmac, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { StorageConfig } from '../src';

/**
 * Sustituto de R2 para las pruebas. No es R2: imita solo las operaciones que se usan, pero comprueba la
 * firma de cada petición a partir de lo que llega por la red, con código propio.
 */
export async function startS3Double() {
  const objects = new Map<string, Buffer>();
  const uploads = new Map<string, { key: string; parts: Map<number, Buffer> }>();
  const server = createServer((request, response) => {
    // Las reglas CORS que la guía pide poner en el bucket.
    response.setHeader('access-control-allow-origin', '*');
    response.setHeader('access-control-expose-headers', 'ETag');
    if (request.method === 'OPTIONS') {
      response.setHeader('access-control-allow-methods', 'GET, PUT');
      response.setHeader('access-control-allow-headers', 'content-type, range');
      response.writeHead(204).end();
      return;
    }
    void readBody(request).then((body) => {
      const { status, text, headers } = handle(request, body);
      response.writeHead(status, headers ?? {}).end(request.method === 'HEAD' ? undefined : text);
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  const config: StorageConfig = {
    endpoint: `http://127.0.0.1:${port}`,
    bucket: 'pruebas',
    accessKeyId: 'identificador',
    secretAccessKey: 'secreto',
  };

  interface Reply {
    status: number;
    text?: string | Buffer;
    headers?: Record<string, string | number>;
  }
  const error = (status: number, code: string): Reply => ({
    status,
    text: `<Error><Code>${code}</Code></Error>`,
  });

  function handle(request: IncomingMessage, body: Buffer): Reply {
    const url = new URL(request.url ?? '', config.endpoint);
    if (!isSigned(request, url, body, config)) return error(403, 'SignatureDoesNotMatch');
    const key = url.pathname.replace(`/${config.bucket}/`, '');
    const query = url.searchParams;
    const upload = uploads.get(query.get('uploadId') ?? '');
    if (query.has('uploadId') && upload?.key !== key) return error(404, 'NoSuchUpload');

    switch (request.method) {
      case 'POST': {
        if (!upload) {
          const id = randomUUID();
          uploads.set(id, { key, parts: new Map() });
          return { status: 200, text: `<R><UploadId>${id}</UploadId></R>` };
        }
        const wanted = [...body.toString().matchAll(/<PartNumber>(\d+)<.*?<ETag>"?(\w+)"?</g)];
        const parts = wanted.map(([, number, tag]) => {
          const part = upload.parts.get(Number(number));
          return part && etag(part) === tag ? part : undefined;
        });
        // S3 responde 200 y pone el error en el cuerpo.
        if (parts.includes(undefined)) return error(200, 'InvalidPart');
        objects.set(key, Buffer.concat(parts.filter((part) => part !== undefined)));
        uploads.delete(query.get('uploadId') ?? '');
        return { status: 200, text: '<Ok/>' };
      }
      case 'PUT':
        if (upload) upload.parts.set(Number(query.get('partNumber')), body);
        else objects.set(key, body);
        return { status: 200, headers: { etag: `"${etag(body)}"` } };
      case 'DELETE':
        if (upload) uploads.delete(query.get('uploadId') ?? '');
        else objects.delete(key);
        return { status: 204 };
      default: {
        const object = objects.get(key);
        if (!object) return error(404, 'NoSuchKey');
        const [, start, end] = /^bytes=(\d+)-(\d+)$/.exec(request.headers.range ?? '') ?? [];
        if (start !== undefined && end !== undefined) {
          const part = object.subarray(Number(start), Number(end) + 1);
          const range = `bytes ${start}-${Number(start) + part.length - 1}/${object.length}`;
          return { status: 206, text: part, headers: { 'content-range': range } };
        }
        const type = query.get('response-content-type') ?? 'application/octet-stream';
        return {
          status: 200,
          text: object,
          headers: { 'content-length': object.length, 'content-type': type },
        };
      }
    }
  }

  return {
    config,
    objects,
    uploads,
    close: () => new Promise((done) => server.close(done)),
  };
}

const etag = (body: Buffer) => createHash('md5').update(body).digest('hex');

async function readBody(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

function isSigned(request: IncomingMessage, url: URL, body: Buffer, config: StorageConfig) {
  const presigned = url.searchParams.has('X-Amz-Signature');
  const header = request.headers.authorization ?? '';
  const read = (query: string, field: string) =>
    (presigned ? url.searchParams.get(query) : RegExp(`${field}=([^,]+)`).exec(header)?.[1]) ?? '';
  const names = read('X-Amz-SignedHeaders', 'SignedHeaders').split(';');
  const [, ...scope] = read('X-Amz-Credential', 'Credential').split('/');
  const date = presigned
    ? (url.searchParams.get('X-Amz-Date') ?? '')
    : String(request.headers['x-amz-date']);
  if (presigned) {
    const issued = Date.parse(
      date.replace(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/, '$1-$2-$3T$4:$5:$6Z'),
    );
    if (Date.now() > issued + Number(url.searchParams.get('X-Amz-Expires')) * 1000) return false;
  }
  const digest = createHash('sha256').update(body).digest('hex');
  if (!presigned && request.headers['x-amz-content-sha256'] !== digest) return false;
  const canonical = [
    request.method,
    url.pathname,
    url.search
      .slice(1)
      .split('&')
      .filter((pair) => !pair.startsWith('X-Amz-Signature='))
      .sort()
      .join('&'),
    ...names.map((name) => `${name}:${String(request.headers[name])}`),
    '',
    names.join(';'),
    presigned ? 'UNSIGNED-PAYLOAD' : digest,
  ].join('\n');
  const text = [
    'AWS4-HMAC-SHA256',
    date,
    scope.join('/'),
    createHash('sha256').update(canonical).digest('hex'),
  ].join('\n');
  let key: Buffer = Buffer.from(`AWS4${config.secretAccessKey}`);
  for (const part of [...scope, text]) key = createHmac('sha256', key).update(part).digest();
  return key.toString('hex') === read('X-Amz-Signature', 'Signature');
}
