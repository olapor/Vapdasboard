import { FRAME_RATES, frameRateKey } from '@framecut/core';
import type { FrameRate } from '@framecut/core';

export const FORMATS = [
  { id: 'hd', name: 'Horizontal HD', ratio: '16:9', width: 1920, height: 1080 },
  { id: 'uhd', name: 'Horizontal 4K', ratio: '16:9', width: 3840, height: 2160 },
  { id: 'vertical', name: 'Vertical', ratio: '9:16', width: 1080, height: 1920 },
  { id: 'cuadrado', name: 'Cuadrado', ratio: '1:1', width: 1080, height: 1080 },
  { id: 'retrato', name: 'Retrato', ratio: '4:5', width: 1080, height: 1350 },
] as const;

export type Format = (typeof FORMATS)[number];

const decimal = new Intl.NumberFormat('es', { maximumFractionDigits: 3 });

export function formatFrameRate(rate: FrameRate): string {
  return `${decimal.format(rate.num / rate.den)} fps`;
}

export const FRAME_RATE_OPTIONS = FRAME_RATES.map((rate) => ({
  value: frameRateKey(rate),
  label: formatFrameRate(rate),
}));
