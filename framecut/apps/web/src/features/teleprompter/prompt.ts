/** Ritmo tranquilo de alguien que habla a cámara. */
export const SPEAKING_WPM = 140;

export interface PromptSettings {
  /** Palabras por minuto a las que sube el texto. */
  speed: number;
  /** Tamaño de la letra, en píxeles. */
  size: number;
}

export const LIMITS = {
  speed: { min: 80, max: 220, step: 10 },
  size: { min: 24, max: 56, step: 4 },
} as const;

export const DEFAULT_SETTINGS: PromptSettings = { speed: SPEAKING_WPM, size: 32 };

export function clampSetting(key: keyof PromptSettings, value: number): number {
  const { min, max } = LIMITS[key];
  return Math.min(max, Math.max(min, value));
}

/** Lo guardado puede ser de otra versión, o no ser nada. */
export function parseSettings(saved: unknown): PromptSettings {
  const read = (key: keyof PromptSettings) => {
    const value = (saved as Partial<Record<string, unknown>> | null | undefined)?.[key];
    return typeof value === 'number' && Number.isFinite(value)
      ? clampSetting(key, value)
      : DEFAULT_SETTINGS[key];
  };
  return { speed: read('speed'), size: read('size') };
}

/** Los signos sueltos, como una raya de diálogo, no se leen. */
export const countWords = (text: string): number =>
  text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

export const speakingSeconds = (text: string): number =>
  Math.round((countWords(text) / SPEAKING_WPM) * 60);

export function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/**
 * Píxeles por segundo para que el texto entero pase al ritmo pedido. Al depender del alto que ocupa, una
 * letra más grande no obliga a leer más deprisa.
 */
export function scrollSpeed(height: number, words: number, wordsPerMinute: number): number {
  return words > 0 ? (height * wordsPerMinute) / 60 / words : 0;
}

/** Tras un parón del navegador, el texto no debe dar un salto. */
const LONGEST_FRAME = 100;

export function scrollOffset(
  from: number,
  elapsedMs: number,
  pixelsPerSecond: number,
  max: number,
): number {
  const elapsed = Math.min(LONGEST_FRAME, Math.max(0, elapsedMs));
  return Math.min(Math.max(0, max), from + (elapsed / 1000) * pixelsPerSecond);
}
