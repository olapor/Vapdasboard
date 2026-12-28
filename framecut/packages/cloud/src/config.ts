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

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);
const parsesAs = (accept: (url: URL) => boolean) => (value: string) => {
  const url = URL.parse(value);
  return url !== null && accept(url);
};
const isLocal = (url: URL) => url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname);
/** Servicio de sustitución para las pruebas: nunca una dirección de fuera de este equipo. */
const localService = z.string().trim().refine(parsesAs(isLocal), 'solo puede ser local');

const databaseSchema = z.object({
  SUPABASE_URL: required.pipe(z.url({ protocol: /^https?$/, error: 'no es una URL' })),
  SUPABASE_SECRET_KEY: required.startsWith('sb_secret_', 'debe ser la clave secreta (sb_secret_…)'),
});

const accountsSchema = databaseSchema.extend({
  SUPABASE_PUBLISHABLE_KEY: required.startsWith(
    'sb_publishable_',
    'debe ser la clave publicable (sb_publishable_…)',
  ),
  // Los enlaces de los correos se construyen con ella y no con la cabecera `Host`, que la elige quien
  // hace la petición: podría pedir que el enlace de otra persona llevara a su servidor.
  SITE_URL: required
    .refine(
      parsesAs((url) => url.protocol === 'https:' || isLocal(url)),
      'debe ser la dirección de la web, con https://',
    )
    .transform((value) => new URL(value).origin),
});

const storageSchema = z.object({
  /** Solo para un bucket con jurisdicción, que tiene otra dirección. */
  R2_ENDPOINT: z
    .string()
    .trim()
    .refine(
      parsesAs(
        (url) =>
          isLocal(url) ||
          (url.protocol === 'https:' && url.hostname.endsWith('.r2.cloudflarestorage.com')),
      ),
      'no es una dirección de R2',
    )
    .transform((value) => new URL(value).origin)
    .optional(),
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

/** Con esto basta para la tienda. Las suscripciones necesitan además sus precios. */
const paymentsSchema = z.object({
  STRIPE_SECRET_KEY: required.regex(/^(sk|rk)_(test|live)_/, 'debe empezar por sk_ o rk_'),
  STRIPE_API_URL: localService.optional(),
  STRIPE_WEBHOOK_SECRET: required.startsWith('whsec_', 'debe empezar por whsec_'),
});

const stripeSchema = paymentsSchema
  .extend({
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

const socialSchema = z
  .object({
    SOCIAL_SECRET: required.refine(
      (value) => Buffer.from(value, 'base64').length === 32,
      'deben ser 32 bytes en base64',
    ),
    YOUTUBE_CLIENT_ID: required.optional(),
    YOUTUBE_CLIENT_SECRET: required.optional(),
    TIKTOK_CLIENT_KEY: required.optional(),
    TIKTOK_CLIENT_SECRET: required.optional(),
    SOCIAL_TEST_URL: localService.optional(),
  })
  .superRefine((env, context) => {
    const pairs = [
      ['YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET'],
      ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'],
    ] as const;
    for (const pair of pairs) {
      const missing = pair.filter((name) => !env[name]);
      if (missing.length !== 1) continue;
      context.addIssue({ code: 'custom', path: missing, message: 'falta' });
    }
  });

const aiSchema = z.object({
  ANTHROPIC_API_KEY: required.startsWith('sk-ant-', 'debe empezar por sk-ant-'),
  // Sin valor por defecto: el modelo decide lo que cuesta cada uso, y lo elige el propietario.
  ANTHROPIC_MODEL: required.regex(/^[\w.:@-]+$/, 'no es un identificador de modelo'),
  ANTHROPIC_API_URL: localService.optional(),
});

export interface DatabaseConfig {
  url: string;
  secretKey: string;
}

export interface AccountsConfig {
  database: DatabaseConfig;
  publishableKey: string;
  /** Origen de la web, sin barra final. */
  siteUrl: string;
}

export interface StorageConfig {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export type PaidPlanId = 'creator' | 'pro' | 'studio';

export interface PaymentsConfig {
  secretKey: string;
  apiUrl: string;
  webhookSecret: string;
}

export interface StripeConfig extends PaymentsConfig {
  planByPrice: ReadonlyMap<string, PaidPlanId>;
}

export interface AppCredentials {
  clientId: string;
  clientSecret: string;
}

/** Redes en las que se puede publicar. Cada una se enciende con las claves de su aplicación. */
export interface SocialConfig {
  /** Cifra los permisos guardados. 32 bytes en base64. */
  secret: string;
  youtube?: AppCredentials;
  tiktok?: AppCredentials;
  /** Servicio de sustitución para las pruebas. */
  testUrl?: string;
}

export interface AiConfig {
  apiKey: string;
  model: string;
  apiUrl: string;
}

export function readDatabaseConfig(env: Environment): DatabaseConfig {
  const values = read(databaseSchema, env);
  return { url: values.SUPABASE_URL, secretKey: values.SUPABASE_SECRET_KEY };
}

export function readAccountsConfig(env: Environment): AccountsConfig {
  const values = read(accountsSchema, env);
  return {
    database: { url: values.SUPABASE_URL, secretKey: values.SUPABASE_SECRET_KEY },
    publishableKey: values.SUPABASE_PUBLISHABLE_KEY,
    siteUrl: values.SITE_URL,
  };
}

export function readStorageConfig(env: Environment): StorageConfig {
  const values = read(storageSchema, env);
  return {
    endpoint: values.R2_ENDPOINT ?? `https://${values.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    bucket: values.R2_BUCKET,
    accessKeyId: values.R2_ACCESS_KEY_ID,
    secretAccessKey: values.R2_SECRET_ACCESS_KEY,
  };
}

export function readPaymentsConfig(env: Environment): PaymentsConfig {
  const values = read(paymentsSchema, env);
  return {
    secretKey: values.STRIPE_SECRET_KEY,
    apiUrl: values.STRIPE_API_URL ?? 'https://api.stripe.com',
    webhookSecret: values.STRIPE_WEBHOOK_SECRET,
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
    secretKey: values.STRIPE_SECRET_KEY,
    apiUrl: values.STRIPE_API_URL ?? 'https://api.stripe.com',
    webhookSecret: values.STRIPE_WEBHOOK_SECRET,
    planByPrice: new Map(
      plans.flatMap(([plan, list]) => list.map((price): [string, PaidPlanId] => [price, plan])),
    ),
  };
}

export function readSocialConfig(env: Environment): SocialConfig {
  const values = read(socialSchema, env);
  const app = (clientId: string | undefined, clientSecret: string | undefined) =>
    clientId && clientSecret ? { clientId, clientSecret } : undefined;
  const youtube = app(values.YOUTUBE_CLIENT_ID, values.YOUTUBE_CLIENT_SECRET);
  const tiktok = app(values.TIKTOK_CLIENT_KEY, values.TIKTOK_CLIENT_SECRET);
  return {
    secret: values.SOCIAL_SECRET,
    ...(youtube && { youtube }),
    ...(tiktok && { tiktok }),
    ...(values.SOCIAL_TEST_URL && { testUrl: values.SOCIAL_TEST_URL }),
  };
}

export function readAiConfig(env: Environment): AiConfig {
  const values = read(aiSchema, env);
  return {
    apiKey: values.ANTHROPIC_API_KEY,
    model: values.ANTHROPIC_MODEL,
    apiUrl: values.ANTHROPIC_API_URL ?? 'https://api.anthropic.com',
  };
}

export interface CloudConfig {
  accounts?: AccountsConfig;
  storage?: StorageConfig;
  /** Cobros sueltos: la tienda. */
  payments?: PaymentsConfig;
  /** Suscripciones. */
  billing?: StripeConfig;
  social?: SocialConfig;
  ai?: AiConfig;
  /** Partes a medio configurar. Quedan apagadas: la aplicación funciona igual sin ellas. */
  problems: ConfigurationError[];
}

/**
 * Lo que está configurado. Sin ninguna variable no hay nube, y es una situación normal. Los archivos y los
 * pagos necesitan cuentas; la IA también, y solo la usa quien tiene un plan de pago (lo decide la base de datos). Una clave secreta publicada sí es un error que detiene la aplicación.
 */
export function readCloudConfig(source: Environment): CloudConfig {
  assertNoPublicSecrets(source);
  const vercel = source['VERCEL_PROJECT_PRODUCTION_URL'];
  const env = vercel && !source['SITE_URL'] ? { ...source, SITE_URL: `https://${vercel}` } : source;
  const problems: ConfigurationError[] = [];
  const attempt = <T>(variables: readonly string[], reader: (env: Environment) => T) => {
    // Una plantilla sin rellenar deja las variables vacías.
    if (!variables.some((name) => source[name]?.trim())) return undefined;
    try {
      return reader(
        Object.fromEntries(Object.entries(env).filter(([, value]) => value?.trim() !== '')),
      );
    } catch (error) {
      if (!(error instanceof ConfigurationError)) throw error;
      problems.push(error);
      return undefined;
    }
  };
  const accounts = attempt(
    ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY'],
    readAccountsConfig,
  );
  if (!accounts) return { problems };
  const storage = attempt(Object.keys(storageSchema.shape), readStorageConfig);
  const payments = attempt(Object.keys(paymentsSchema.shape), readPaymentsConfig);
  // Con las claves mal puestas ya hay un aviso; repetirlo por cada parte solo confunde.
  const paymentsWrong = !payments && Object.keys(paymentsSchema.shape).some((name) => env[name]);
  const billing = paymentsWrong
    ? undefined
    : attempt(
        ['STRIPE_PRICES_CREATOR', 'STRIPE_PRICES_PRO', 'STRIPE_PRICES_STUDIO'],
        readStripeConfig,
      );
  const social = attempt(Object.keys(socialSchema.shape), readSocialConfig);
  const ai = attempt(Object.keys(aiSchema.shape), readAiConfig);
  return {
    accounts,
    ...(storage && { storage }),
    ...(payments && { payments }),
    ...(billing && { billing }),
    ...(social && { social }),
    ...(ai && { ai }),
    problems,
  };
}

/** El mensaje nombra la variable y el problema, nunca su valor: acaba en los registros. */
function read<T>(schema: z.ZodType<T>, env: Environment): T {
  assertNoPublicSecrets(env);
  const result = schema.safeParse(env);
  if (result.success) return result.data;
  throw new ConfigurationError(
    result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
  );
}

function assertNoPublicSecrets(env: Environment): void {
  const leaks = publicSecrets(env);
  if (leaks.length === 0) return;
  throw new ConfigurationError(
    leaks.map((name) => `${name}: contiene una clave secreta y se publicaría en el navegador`),
  );
}

const SECRET_NAMES = [
  'SUPABASE_SECRET_KEY',
  'R2_SECRET_ACCESS_KEY',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'SOCIAL_SECRET',
  'YOUTUBE_CLIENT_SECRET',
  'TIKTOK_CLIENT_SECRET',
  'ANTHROPIC_API_KEY',
];
const SECRET_PREFIX = /^(sb_secret_|whsec_|sk_|rk_|sk-ant-)/;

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
