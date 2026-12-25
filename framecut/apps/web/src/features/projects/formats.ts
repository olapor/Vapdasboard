import { FRAME_RATES, frameRateKey } from '@framecut/core';
import type { FrameRate } from '@framecut/core';
import { MESSAGES } from '@/i18n/locale';
import type { Locale } from '@/i18n/locale';

export const FORMATS = [
  { id: 'hd', ratio: '16:9', width: 1920, height: 1080 },
  { id: 'uhd', ratio: '16:9', width: 3840, height: 2160 },
  { id: 'vertical', ratio: '9:16', width: 1080, height: 1920 },
  { id: 'square', ratio: '1:1', width: 1080, height: 1080 },
  { id: 'portrait', ratio: '4:5', width: 1080, height: 1350 },
] as const;

export type Format = (typeof FORMATS)[number];

export function formatFrameRateValue(framesPerSecond: number, locale: Locale): string {
  const value = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
  return MESSAGES[locale].fps(value.format(framesPerSecond));
}

export function formatFrameRate(rate: FrameRate, locale: Locale): string {
  return formatFrameRateValue(rate.num / rate.den, locale);
}

export function frameRateOptions(locale: Locale) {
  return FRAME_RATES.map((rate) => ({
    value: frameRateKey(rate),
    label: formatFrameRate(rate, locale),
  }));
}
