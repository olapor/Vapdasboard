import { describe, expect, it } from 'vitest';
import {
  ConfigurationError,
  readDatabaseConfig,
  readStorageConfig,
  readStripeConfig,
} from './config';

const storage = {
  R2_ACCOUNT_ID: '0'.repeat(32),
  R2_BUCKET: 'framecut-pruebas',
  R2_ACCESS_KEY_ID: 'identificador',
  R2_SECRET_ACCESS_KEY: 'valor-muy-secreto',
};
const stripe = {
  STRIPE_WEBHOOK_SECRET: 'whsec_x',
  STRIPE_PRICES_CREATOR: 'price_a, price_b',
  STRIPE_PRICES_PRO: 'price_c',
  STRIPE_PRICES_STUDIO: 'price_d',
};
const messageOf = (read: () => unknown) => {
  try {
    read();
  } catch (error) {
    if (error instanceof ConfigurationError) return error.message;
    throw error;
  }
  throw new Error('Tenía que fallar');
};

describe('configuración', () => {
  it('nombra todo lo que falta de una vez', () => {
    const message = messageOf(() => readStorageConfig({ R2_BUCKET: ' ' }));
    expect(message).toContain('R2_ACCOUNT_ID: falta');
    expect(message).toContain('R2_BUCKET: está vacía');
    expect(message).toContain('R2_SECRET_ACCESS_KEY: falta');
  });

  it('no escribe los valores en el error', () => {
    const message = messageOf(() => readStorageConfig({ ...storage, R2_ACCOUNT_ID: 'MAL' }));
    expect(message).not.toContain('MAL');
    expect(message).not.toContain('valor-muy-secreto');
  });

  it('se niega a arrancar si un secreto llegaría al navegador', () => {
    const token = `x.${Buffer.from('{"role":"service_role"}').toString('base64url')}.x`;
    for (const leaked of ['valor-muy-secreto', 'sb_secret_abc', 'whsec_x', token]) {
      const env = { ...storage, NEXT_PUBLIC_ALGO: leaked };
      expect(messageOf(() => readStorageConfig(env))).toContain('NEXT_PUBLIC_ALGO');
    }
    const env = { ...storage, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc' };
    expect(readStorageConfig(env).bucket).toBe('framecut-pruebas');
  });

  it('exige la clave secreta de Supabase, no la pública', () => {
    const env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SECRET_KEY: 'sb_publishable_a' };
    expect(messageOf(() => readDatabaseConfig(env))).toContain('sb_secret_');
  });

  it('un plan puede tener varios precios, pero un precio solo un plan', () => {
    expect([...readStripeConfig(stripe).planByPrice]).toEqual([
      ['price_a', 'creator'],
      ['price_b', 'creator'],
      ['price_c', 'pro'],
      ['price_d', 'studio'],
    ]);
    const repeated = { ...stripe, STRIPE_PRICES_PRO: 'price_a' };
    expect(messageOf(() => readStripeConfig(repeated))).toContain('está en dos planes');
  });
});
