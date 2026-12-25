import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';

const positive = z.coerce.number().positive();
const integer = z.coerce.number().int().positive();
const MIB = 1024 ** 2;

const PRESETS = ['ultrafast', 'superfast', 'veryfast', 'faster', 'fast', 'medium', 'slow'] as const;

/** Lo que comparten el worker y la herramienta local. */
const renderFields = {
  RENDER_WORK_DIR: z.string().min(1).default(join(tmpdir(), 'framecut-render')),
  RENDER_FFMPEG_PATH: z.string().min(1).default('ffmpeg'),
  RENDER_FFPROBE_PATH: z.string().min(1).default('ffprobe'),
  RENDER_CHROMIUM_PATH: z.string().min(1).optional(),
  /** Solo se debe quitar en desarrollo: es lo que contiene un archivo que explote un fallo. */
  RENDER_CHROMIUM_SANDBOX: z.stringbool().default(true),
  /** Componer cuesta mucho más que codificar: uno más rápido apenas ahorra y se ve peor. */
  RENDER_X264_PRESET: z.enum(PRESETS).default('medium'),
  /** Hilos de cada FFmpeg. Cero, los que decida x264. */
  RENDER_X264_THREADS: z.coerce.number().int().min(0).default(0),
  RENDER_MAX_DURATION_SECONDS: positive.default(3600),
  RENDER_MAX_PIXELS: integer.default(3840 * 2160),
  RENDER_MAX_CLIPS: integer.default(5000),
  RENDER_MAX_OUTPUT_MB: integer.default(8192),
  RENDER_MAX_SOURCE_MB: integer.default(4096),
  RENDER_MAX_MEMORY_MB: integer.default(6144),
  RENDER_JOB_TIMEOUT_SECONDS: positive.default(4 * 3600),
  RENDER_STALL_TIMEOUT_SECONDS: positive.default(180),
};

const workerFields = {
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'Se espera postgres://…'),
  RENDER_STORAGE_DIR: z.string().min(1),
  RENDER_CONCURRENCY: integer.max(64).default(1),
  RENDER_POLL_SECONDS: positive.default(2),
  /** Si en este tiempo no da señales, otro worker recoge el trabajo. */
  RENDER_LEASE_SECONDS: positive.default(45),
  /** Cada cuánto renueva la reserva y guarda el progreso, todo en una sola escritura. */
  RENDER_HEARTBEAT_SECONDS: positive.default(5),
  RENDER_RETRY_BASE_SECONDS: positive.default(30),
};

const renderSchema = z.object(renderFields).transform(toRenderConfig);
const workerSchema = z
  .object({ ...renderFields, ...workerFields })
  .refine((env) => env.RENDER_LEASE_SECONDS >= 3 * env.RENDER_HEARTBEAT_SECONDS, {
    path: ['RENDER_LEASE_SECONDS'],
    message: 'Debe ser al menos el triple de RENDER_HEARTBEAT_SECONDS',
  })
  .transform((env) => ({
    ...toRenderConfig(env),
    databaseUrl: env.DATABASE_URL,
    storageDirectory: env.RENDER_STORAGE_DIR,
    worker: {
      concurrency: env.RENDER_CONCURRENCY,
      pollSeconds: env.RENDER_POLL_SECONDS,
      leaseSeconds: env.RENDER_LEASE_SECONDS,
      heartbeatSeconds: env.RENDER_HEARTBEAT_SECONDS,
      retryBaseSeconds: env.RENDER_RETRY_BASE_SECONDS,
    },
  }));

function toRenderConfig(env: z.infer<z.ZodObject<typeof renderFields>>) {
  return {
    workDirectory: env.RENDER_WORK_DIR,
    tools: {
      ffmpeg: env.RENDER_FFMPEG_PATH,
      ffprobe: env.RENDER_FFPROBE_PATH,
      chromium: env.RENDER_CHROMIUM_PATH,
      sandbox: env.RENDER_CHROMIUM_SANDBOX,
      preset: env.RENDER_X264_PRESET,
      threads: env.RENDER_X264_THREADS,
    },
    limits: {
      maxDurationSeconds: env.RENDER_MAX_DURATION_SECONDS,
      maxPixels: env.RENDER_MAX_PIXELS,
      maxClips: env.RENDER_MAX_CLIPS,
      maxOutputBytes: env.RENDER_MAX_OUTPUT_MB * MIB,
      maxSourceBytes: env.RENDER_MAX_SOURCE_MB * MIB,
      maxMemoryBytes: env.RENDER_MAX_MEMORY_MB * MIB,
      jobTimeoutSeconds: env.RENDER_JOB_TIMEOUT_SECONDS,
      stallTimeoutSeconds: env.RENDER_STALL_TIMEOUT_SECONDS,
    },
  };
}

export type RenderConfig = ReturnType<typeof toRenderConfig>;
export type WorkerConfig = z.infer<typeof workerSchema>;
export type WorkerSettings = WorkerConfig['worker'];

export const readRenderConfig = (env: NodeJS.ProcessEnv): RenderConfig => read(renderSchema, env);
export const readWorkerConfig = (env: NodeJS.ProcessEnv): WorkerConfig => read(workerSchema, env);

function read<T>(schema: z.ZodType<T>, env: NodeJS.ProcessEnv): T {
  const result = schema.safeParse(env);
  if (result.success) return result.data;
  // Sin los valores: entre ellos puede estar la contraseña de la base de datos.
  const issues = result.error.issues.map(({ path, message }) => `  ${path.join('.')}: ${message}`);
  throw new Error(`Configuración no válida:\n${issues.join('\n')}`);
}
