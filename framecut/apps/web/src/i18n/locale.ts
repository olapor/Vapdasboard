import { en } from './en';
import { es } from './es';
import type { Messages } from './es';

export const MESSAGES = { es, en } satisfies Record<string, Messages>;
export type Locale = keyof typeof MESSAGES;
export const LOCALES = Object.keys(MESSAGES) as Locale[];
export const LOCALE_COOKIE = 'framecut-idioma';

const isLocale = (value: string | undefined): value is Locale =>
  value !== undefined && Object.hasOwn(MESSAGES, value);

/** La elección guardada manda; si no la hay, el primer idioma admitido del navegador. */
export function resolveLocale(saved: string | undefined, acceptLanguage: string | null): Locale {
  if (isLocale(saved)) return saved;
  const preferred = (acceptLanguage ?? '')
    .split(',')
    .map((entry) => {
      const [tag = '', ...parameters] = entry.trim().split(';');
      const quality = parameters.find((p) => p.trim().startsWith('q='));
      return {
        language: tag.toLowerCase().split('-')[0],
        quality: quality ? Number(quality.trim().slice(2)) : 1,
      };
    })
    .sort((a, b) => b.quality - a.quality)
    .find((entry) => entry.quality > 0 && isLocale(entry.language));
  // Quien no pide español ni otro idioma admitido entenderá mejor el inglés.
  return (preferred?.language as Locale | undefined) ?? 'en';
}
