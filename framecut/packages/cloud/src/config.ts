import { z } from 'zod';

/** Variables de entorno tal como llegan. Se pasan como argumento para no leer `process.env` por libre. */
export type Environment = Readonly<Record<string, string | undefined>>;

export class ConfigurationError extends Error {
  constructor(problems: readonly string[]) {
    super(`Configuración de la nube incompleta o incorrecta:\n- ${problems.join('\n- ')}`);
    this.name = 'ConfigurationError';
  }
}

const required = z.string({ error: 'falta' }).trim().min(1, 'está vacía');

const databaseSchema = z.object({
  SUPABASE_URL: required.pipe(z.url({ protocol: /^https?$/, error: 'no es una URL' })),
  SUPABASE_SECRET_KEY: required.startsWith('sb_secret_', 'debe ser la clave secreta (sb_secret_…)'),
});

const storageSchema = z.object({
  R2_ACCOUNT_ID: required.regex(/^[0-9a-f]{32}$/, 'debe tener 32 cifras hexadecimales'),
  R2_BUCKET: required.regex(
    /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/,
    'no es un nombre de bucket válido',
  ),
  R2_ACCESS_KEY_ID: required,
  R2_SECRET_ACCESS_KEY: required,
});

const prices = required
  .transform((list) => list.split(',').map((price) => price.trim()))
  .refine((list) => list.every((price) => /^price_\w+$/.test(price)), {
    error: 'debe contener identificadores de precio (price_…) separados por comas',
  });

const stripeSchema = z
  .object({
    STRIPE_WEBHOOK_SECRET: required.startsWith('whsec_', 'debe empezar por whsec_'),
    STRIPE_PRICES_CREATOR: prices,
    STRIPE_PRICES_PRO: prices,
    STRIPE_PRICES_STUDIO: prices,
  })
  .superRefine((env, context) => {
    const all = [
      ...env.STRIPE_PRICES_CREATOR,
      ...env.STRIPE_PRICES_PRO,
      ...env.STRIPE_PRICES_STUDIO,
    ];
    if (new Set(all).size === all.length) return;
    context.addIssue({
      code: 'custom',
      path: ['STRIPE_PRICES_*'],
      message: 'el mismo precio está en dos planes',
    });
  });

export interface DatabaseConfig {
  url: string;
  secretKey: string;
}

export interface StorageConfig {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export type PaidPlanId = 'creator' | 'pro' | 'studio';

export interface StripeConfig {
  webhookSecret: string;
  planByPrice: ReadonlyMap<string, PaidPlanId>;
}

export function readDatabaseConfig(env: Environment): DatabaseConfig {
  const values = read(databaseSchema, env);
  return { url: values.SUPABASE_URL, secretKey: values.SUPABASE_SECRET_KEY };
}

export function readStorageConfig(env: Environment): StorageConfig {
  const values = read(storageSchema, env);
  return {
    endpoint: `https://${values.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    bucket: values.R2_BUCKET,
    accessKeyId: values.R2_ACCESS_KEY_ID,
    secretAccessKey: values.R2_SECRET_ACCESS_KEY,
  };
}

export function readStripeConfig(env: Environment): StripeConfig {
  const values = read(stripeSchema, env);
  const plans: [PaidPlanId, string[]][] = [
    ['creator', values.STRIPE_PRICES_CREATOR],
    ['pro', values.STRIPE_PRICES_PRO],
    ['studio', values.STRIPE_PRICES_STUDIO],
  ];
  return {
    webhookSecret: values.STRIPE_WEBHOOK_SECRET,
    planByPrice: new Map(
      plans.flatMap(([plan, list]) => list.map((price): [string, PaidPlanId] => [price, plan])),
    ),
  };
}

/** El mensaje nombra la variable y el problema, nunca su valor: acaba en los registros. */
function read<T>(schema: z.ZodType<T>, env: Environment): T {
  const leaks = publicSecrets(env);
  if (leaks.length > 0) {
    throw new ConfigurationError(
      leaks.map((name) => `${name}: contiene una clave secreta y se publicaría en el navegador`),
    );
  }
  const result = schema.safeParse(env);
  if (result.success) return result.data;
  throw new ConfigurationError(
    result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
  );
}

const SECRET_NAMES = ['SUPABASE_SECRET_KEY', 'R2_SECRET_ACCESS_KEY', 'STRIPE_WEBHOOK_SECRET'];
const SECRET_PREFIX = /^(sb_secret_|whsec_|sk_|rk_)/;

/** Next.js incluye en el código del navegador toda variable que empiece por `NEXT_PUBLIC_`. */
function publicSecrets(env: Environment): string[] {
  const secrets = new Set(SECRET_NAMES.map((name) => env[name]?.trim()).filter(Boolean));
  return Object.entries(env).flatMap(([name, raw]) => {
    const value = raw?.trim();
    if (!name.startsWith('NEXT_PUBLIC_') || !value) return [];
    return SECRET_PREFIX.test(value) || secrets.has(value) || isServiceRoleToken(value)
      ? [name]
      : [];
  });
}

/** Las claves antiguas de Supabase son JWT: la pública y la secreta solo difieren en el rol. */
function isServiceRoleToken(value: string): boolean {
  const payload = value.split('.')[1];
  return payload ? Buffer.from(payload, 'base64url').includes('"service_role"') : false;
}
