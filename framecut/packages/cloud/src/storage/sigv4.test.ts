import { describe, expect, it } from 'vitest';
import { presignUrl, signHeaders } from './sigv4';

/**
 * Ejemplos publicados por AWS («Authenticating Requests: Using the Authorization Header» y «Using Query
 * Parameters», referencia de la API de S3). Las credenciales son las ficticias de su documentación y no
 * abren nada; van partidas para que los detectores de claves no las confundan con unas de verdad.
 */
const context = {
  accessKeyId: ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join(''),
  secretAccessKey: ['wJalrXUtnFEMI', 'K7MDENG', 'bPxRfiCYEXAMPLEKEY'].join('/'),
  region: 'us-east-1',
  service: 's3',
  now: new Date('2013-05-24T00:00:00Z'),
};
const HOST = 'https://examplebucket.s3.amazonaws.com';

const signatureOf = (request: Parameters<typeof signHeaders>[0]) =>
  signHeaders(request, context)['authorization']?.split('Signature=')[1];

describe('firma v4 con los ejemplos de AWS', () => {
  it('GET de un objeto, con cabecera Range', () => {
    const url = new URL('/test.txt', HOST);
    const headers = { Range: 'bytes=0-9' };
    expect(signHeaders({ method: 'GET', url, headers }, context)['authorization']).toBe(
      `AWS4-HMAC-SHA256 Credential=${context.accessKeyId}/20130524/us-east-1/s3/aws4_request,` +
        'SignedHeaders=host;range;x-amz-content-sha256;x-amz-date,' +
        'Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41',
    );
  });

  it('PUT de un objeto, con un carácter especial en la clave', () => {
    const request = {
      method: 'PUT',
      url: new URL('/test$file.text', HOST),
      headers: {
        Date: 'Fri, 24 May 2013 00:00:00 GMT',
        'x-amz-storage-class': 'REDUCED_REDUNDANCY',
      },
      body: 'Welcome to Amazon S3.',
    };
    expect(signatureOf(request)).toBe(
      '98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd',
    );
  });

  it('parámetro sin valor y parámetros ordenados', () => {
    expect(signatureOf({ method: 'GET', url: new URL('/?lifecycle', HOST) })).toBe(
      'fea454ca298b7da1c68078a5d1bdbfbbe0d65c699e0f91ac7a200a0136783543',
    );
    expect(signatureOf({ method: 'GET', url: new URL('/?prefix=J&max-keys=2', HOST) })).toBe(
      '34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7',
    );
  });

  it('URL firmada', () => {
    const request = { method: 'GET', url: new URL('/test.txt', HOST), expiresSeconds: 86_400 };
    const url = new URL(presignUrl(request, context));
    expect(url.searchParams.get('X-Amz-Signature')).toBe(
      'aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404',
    );
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe('host');
  });
});
