import type { z } from 'zod';

export interface Sealer {
  /** `purpose` ata lo cifrado a su uso y a su dueño: en otro sitio no se puede abrir. */
  seal: (value: unknown, purpose: string) => Promise<string>;
  /** `undefined` si está manipulado, es de otro o la clave ha cambiado. */
  open: <T>(sealed: string, purpose: string, schema: z.ZodType<T>) => Promise<T | undefined>;
}

const NONCE_BYTES = 12;

/** AES-256-GCM. Lo que se guarda en la base de datos no sirve de nada sin la clave del servidor. */
export function createSealer(secret: string): Sealer {
  const raw = Uint8Array.from(Buffer.from(secret, 'base64'));
  const key = crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const context = (purpose: string) => new TextEncoder().encode(purpose);
  return {
    async seal(value, purpose) {
      const iv = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
      const data = new TextEncoder().encode(JSON.stringify(value));
      const algorithm = { name: 'AES-GCM', iv, additionalData: context(purpose) };
      const sealed = await crypto.subtle.encrypt(algorithm, await key, data);
      return Buffer.concat([iv, new Uint8Array(sealed)]).toString('base64url');
    },
    async open(sealed, purpose, schema) {
      const bytes = Uint8Array.from(Buffer.from(sealed, 'base64url'));
      const iv = bytes.slice(0, NONCE_BYTES);
      const algorithm = { name: 'AES-GCM', iv, additionalData: context(purpose) };
      try {
        const data = await crypto.subtle.decrypt(algorithm, await key, bytes.slice(NONCE_BYTES));
        const parsed = schema.safeParse(JSON.parse(new TextDecoder().decode(data)));
        return parsed.success ? parsed.data : undefined;
      } catch {
        return undefined;
      }
    },
  };
}
