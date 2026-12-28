import { z } from 'zod';

/*
 * Lo que se piden y se contestan la página y el servidor en las funciones con IA. Es lo único de este
 * paquete que llega al navegador: aquí no puede haber nada privado.
 */

/** Tamaño de cada petición. Junto con lo que puede contestar, decide lo que cuesta un uso como máximo. */
export const AI_LIMITS = {
  /** Subtítulos que se corrigen o traducen de una vez. Los demás van en otra petición. */
  lines: 120,
  lineCharacters: 6000,
  /** Lo que se dice en el vídeo, para escribir textos y buscar momentos: unos tres cuartos de hora. */
  segments: 800,
  transcriptCharacters: 40_000,
  /** De un solo subtítulo. */
  text: 2000,
} as const;

export const AI_PLATFORMS = ['youtube', 'tiktok', 'instagram'] as const;
export type AiPlatform = (typeof AI_PLATFORMS)[number];

export const AI_LANGUAGES = [
  ...['es', 'en', 'pt', 'fr', 'it', 'de', 'ca', 'gl', 'eu', 'nl', 'pl', 'ro', 'ru', 'uk', 'tr'],
  ...['ar', 'hi', 'id', 'zh', 'ja', 'ko'],
] as const;

export const MOMENT_SECONDS = { min: 5, max: 180 } as const;
export const MAX_MOMENTS = 5;

const language = z.enum(AI_LANGUAGES);
const text = z.string().trim().min(1).max(AI_LIMITS.text);
const within = (limit: number) => (texts: readonly string[]) =>
  texts.reduce((sum, { length }) => sum + length, 0) <= limit;
const lines = z.array(text).min(1).max(AI_LIMITS.lines).refine(within(AI_LIMITS.lineCharacters));

export const aiRequestSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('publish'),
    platform: z.enum(AI_PLATFORMS),
    language,
    transcript: z.string().trim().min(1).max(AI_LIMITS.transcriptCharacters),
  }),
  z.strictObject({ kind: z.literal('fix'), lines }),
  z.strictObject({ kind: z.literal('translate'), language, lines }),
  z.strictObject({
    kind: z.literal('moments'),
    /** En qué idioma se explican. */
    language,
    segments: z
      .array(
        z
          .strictObject({
            /** Segundos. */
            start: z.number().nonnegative(),
            end: z.number(),
            text,
          })
          .refine(({ start, end }) => end > start),
      )
      .min(1)
      .max(AI_LIMITS.segments)
      .refine((list) => list.every(({ start }, index) => start >= (list[index - 1]?.start ?? 0)))
      .refine((list) => within(AI_LIMITS.transcriptCharacters)(list.map((item) => item.text))),
  }),
]);
export type AiRequest = z.infer<typeof aiRequestSchema>;
export type AiKind = AiRequest['kind'];

export const publishResultSchema = z.object({
  titles: z.array(z.string()),
  description: z.string(),
  tags: z.array(z.string()),
});
export type PublishResult = z.infer<typeof publishResultSchema>;

/** Una por cada línea enviada, en el mismo orden. */
export const linesResultSchema = z.object({ lines: z.array(z.string()) });
export type LinesResult = z.infer<typeof linesResultSchema>;

/** `first` y `last` son posiciones de los tramos enviados, los dos incluidos. */
export const momentsResultSchema = z.object({
  moments: z.array(
    z.object({ first: z.int(), last: z.int(), title: z.string(), reason: z.string() }),
  ),
});
export type MomentsResult = z.infer<typeof momentsResultSchema>;

export interface AiResults {
  publish: PublishResult;
  fix: LinesResult;
  translate: LinesResult;
  moments: MomentsResult;
}
