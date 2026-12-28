import { createHash, createHmac } from 'node:crypto';

/** AWS Signature Version 4, la firma que usan S3 y los servicios compatibles como R2. */

const ALGORITHM = 'AWS4-HMAC-SHA256';
/** En una URL firmada el cuerpo no se conoce de antemano. */
const UNSIGNED_PAYLOAD = 'UNSIGNED-PAYLOAD';

export interface SigningContext {
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
  service: string;
  now: Date;
}

export interface SignableRequest {
  method: string;
  url: URL;
  headers?: Readonly<Record<string, string>>;
}

export const sha256Hex = (data: string | Uint8Array) =>
  createHash('sha256').update(data).digest('hex');

/** Cabeceras completas de una petición que envía el propio servidor. */
export function signHeaders(
  request: SignableRequest & { body?: string },
  context: SigningContext,
): Record<string, string> {
  const payloadHash = sha256Hex(request.body ?? '');
  const { timestamp, scope } = describe(context);
  const headers = {
    ...lowerCaseKeys(request.headers ?? {}),
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': timestamp,
  };
  const signed = canonicalHeaders({ ...headers, host: request.url.host });
  const signature = sign(
    [
      request.method,
      canonicalPath(request.url),
      canonicalQuery([...request.url.searchParams]),
      signed.block,
      signed.names,
      payloadHash,
    ],
    context,
  );
  return {
    ...headers,
    authorization:
      `${ALGORITHM} Credential=${context.accessKeyId}/${scope},` +
      `SignedHeaders=${signed.names},Signature=${signature}`,
  };
}

/**
 * URL que autoriza una única operación hasta que caduque. Quien la use tiene que enviar las cabeceras
 * indicadas con ese valor exacto: así se fijan el tamaño y el tipo de una subida.
 */
export function presignUrl(
  request: SignableRequest & { expiresSeconds: number },
  context: SigningContext,
): string {
  const { timestamp, scope } = describe(context);
  const signed = canonicalHeaders({
    ...lowerCaseKeys(request.headers ?? {}),
    host: request.url.host,
  });
  const query = canonicalQuery([
    ...request.url.searchParams,
    ['X-Amz-Algorithm', ALGORITHM],
    ['X-Amz-Credential', `${context.accessKeyId}/${scope}`],
    ['X-Amz-Date', timestamp],
    ['X-Amz-Expires', String(request.expiresSeconds)],
    ['X-Amz-SignedHeaders', signed.names],
  ]);
  const path = canonicalPath(request.url);
  const signature = sign(
    [request.method, path, query, signed.block, signed.names, UNSIGNED_PAYLOAD],
    context,
  );
  return `${request.url.origin}${path}?${query}&X-Amz-Signature=${signature}`;
}

function describe({ now, region, service }: SigningContext) {
  const timestamp = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const date = timestamp.slice(0, 8);
  return { timestamp, date, scope: `${date}/${region}/${service}/aws4_request` };
}

function sign(canonicalRequest: readonly string[], context: SigningContext): string {
  const { timestamp, date, scope } = describe(context);
  const text = [ALGORITHM, timestamp, scope, sha256Hex(canonicalRequest.join('\n'))].join('\n');
  const key = [date, context.region, context.service, 'aws4_request'].reduce<string | Buffer>(
    (secret, part) => createHmac('sha256', secret).update(part).digest(),
    `AWS4${context.secretAccessKey}`,
  );
  return createHmac('sha256', key).update(text).digest('hex');
}

/** S3 codifica todo salvo los caracteres no reservados; `encodeURIComponent` deja pasar otros cinco. */
const encode = (text: string) =>
  encodeURIComponent(text).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );

const canonicalPath = (url: URL) =>
  url.pathname
    .split('/')
    .map((segment) => encode(decodeURIComponent(segment)))
    .join('/');

const canonicalQuery = (parameters: readonly (readonly [string, string])[]) =>
  parameters
    .map(([name, value]) => [encode(name), encode(value)] as const)
    .sort(([a, x], [b, y]) => compare(a, b) || compare(x, y))
    .map((pair) => pair.join('='))
    .join('&');

/** Orden por código, no por idioma: `localeCompare` daría otra firma. */
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function canonicalHeaders(headers: Readonly<Record<string, string>>) {
  const entries = Object.entries(headers).sort(([a], [b]) => compare(a, b));
  return {
    names: entries.map(([name]) => name).join(';'),
    block: entries
      .map(([name, value]) => `${name}:${value.trim().replace(/\s+/g, ' ')}\n`)
      .join(''),
  };
}

const lowerCaseKeys = (headers: Readonly<Record<string, string>>) =>
  Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]));
