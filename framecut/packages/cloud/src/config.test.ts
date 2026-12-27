import { describe, expect, it } from 'vitest';
import {
  ConfigurationError,
  readCloudConfig,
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
const accounts = {
  SUPABASE_URL: 'https://x.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_a',
  SUPABASE_SECRET_KEY: 'sb_secret_a',
  SITE_URL: 'https://framecut.example/',
};
const stripe = {
  STRIPE_SECRET_KEY: 'sk_test_x',
  STRIPE_WEBHOOK_SECRET: 'whsec_x',
  STRIPE_PRICES_CREATOR: 'price_a, price_b',
  STRIPE_PRICES_PRO: 'price_c',
  STRIPE_PRICES_STUDIO: 'price_d',
};
const ai = { ANTHROPIC_API_KEY: 'sk-ant-pruebas', ANTHROPIC_MODEL: 'modelo-de-pruebas' };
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
    for (const leaked of ['valor-muy-secreto', 'sb_secret_abc', 'whsec_x', 'sk-ant-x', token]) {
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

  it('sin variables no hay nube, ni errores', () => {
    expect(readCloudConfig({})).toEqual({ problems: [] });
    // `.env.example` copiado sin rellenar.
    expect(readCloudConfig({ SUPABASE_URL: '', R2_BUCKET: ' ' })).toEqual({ problems: [] });
  });

  it('enciende cada parte por separado, y ninguna sin cuentas', () => {
    expect(readCloudConfig({ ...storage, ...stripe })).toEqual({ problems: [] });
    const onlyAccounts = readCloudConfig(accounts);
    expect(onlyAccounts.accounts?.siteUrl).toBe('https://framecut.example');
    expect(onlyAccounts.storage).toBeUndefined();
    const all = readCloudConfig({ ...accounts, ...storage, ...stripe });
    expect(all.storage?.endpoint).toBe(`https://${'0'.repeat(32)}.r2.cloudflarestorage.com`);
    expect(all.billing?.apiUrl).toBe('https://api.stripe.com');
    expect(all.problems).toEqual([]);
  });

  it('la IA necesita la clave, el modelo y las suscripciones', () => {
    const all = readCloudConfig({ ...accounts, ...stripe, ...ai });
    expect(all.ai).toEqual({
      apiKey: 'sk-ant-pruebas',
      model: 'modelo-de-pruebas',
      apiUrl: 'https://api.anthropic.com',
    });
    expect(readCloudConfig({ ...accounts, ...stripe })).not.toHaveProperty('ai');
    const wrong: [Record<string, string>, string][] = [
      [{ ...accounts, ...ai }, 'Stripe'],
      [{ ...accounts, ...stripe, ANTHROPIC_API_KEY: 'sk-ant-pruebas' }, 'ANTHROPIC_MODEL: falta'],
      [{ ...accounts, ...stripe, ...ai, ANTHROPIC_API_KEY: 'otra' }, 'ANTHROPIC_API_KEY'],
      [{ ...accounts, ...stripe, ...ai, ANTHROPIC_MODEL: 'el tuyo' }, 'ANTHROPIC_MODEL'],
    ];
    for (const [env, problem] of wrong) {
      const { ai: off, problems } = readCloudConfig(env);
      expect(off).toBeUndefined();
      expect(problems.map(({ message }) => message).join()).toContain(problem);
      expect(problems.map(({ message }) => message).join()).not.toContain('sk-ant-pruebas');
    }
  });

  it('una parte a medias se queda apagada y dice qué falta', () => {
    const {
      accounts: ready,
      storage: off,
      problems,
    } = readCloudConfig({ ...accounts, R2_BUCKET: 'abc' });
    expect(ready).toBeDefined();
    expect(off).toBeUndefined();
    expect(problems.map(({ message }) => message).join()).toContain('R2_ACCOUNT_ID: falta');
  });

  it('se detiene si una clave secreta es pública, aunque no haya nada más', () => {
    const env = { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_abc' };
    expect(messageOf(() => readCloudConfig(env))).toContain('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
  });

  it('toma la dirección de Vercel si no se ha puesto otra', () => {
    const rest = { ...accounts, SITE_URL: '' };
    const env = { ...rest, VERCEL_PROJECT_PRODUCTION_URL: 'framecut.vercel.app' };
    expect(readCloudConfig(env).accounts?.siteUrl).toBe('https://framecut.vercel.app');
    expect(readCloudConfig(rest).problems[0]?.message).toContain('SITE_URL: falta');
  });

  it('no acepta servicios de sustitución fuera de este equipo', () => {
    const wrong = [
      { ...accounts, SITE_URL: 'http://framecut.example' },
      { ...accounts, ...storage, R2_ENDPOINT: 'https://otro.example' },
      { ...accounts, ...stripe, STRIPE_API_URL: 'https://otro.example' },
      { ...accounts, ...stripe, ...ai, ANTHROPIC_API_URL: 'https://otro.example' },
    ];
    for (const env of wrong) expect(readCloudConfig(env).problems).toHaveLength(1);
    const european = `https://${'0'.repeat(32)}.eu.r2.cloudflarestorage.com`;
    const env = { ...accounts, ...storage, R2_ENDPOINT: european };
    expect(readCloudConfig(env).storage?.endpoint).toBe(european);
  });
});
