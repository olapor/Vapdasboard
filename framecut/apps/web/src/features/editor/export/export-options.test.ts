import { describe, expect, it } from 'vitest';
import { exportSettingsSchema, FRAME_RATES } from '@framecut/core';
import {
  AUDIO_BITRATE,
  estimateBytes,
  exportFileName,
  presetBitrate,
  QUALITIES,
  sizeKey,
  sizeOptions,
} from './export-options';

const keys = (width: number, height: number) => sizeOptions({ width, height }).map(sizeKey);

describe('resoluciones', () => {
  it('conserva la proporción exacta, también en vertical y en retrato', () => {
    expect(keys(1920, 1080)).toEqual([
      '3840x2160',
      '2560x1440',
      '1920x1080',
      '1280x720',
      '960x540',
      '640x360',
    ]);
    expect(keys(1080, 1920)).toContain('720x1280');
    expect(keys(1080, 1350)).toEqual([
      '2160x2700',
      '1440x1800',
      '1080x1350',
      '720x900',
      '480x600',
      '360x450',
    ]);
  });

  it('incluye siempre la del proyecto, sin repetirla y solo con números pares', () => {
    for (const [width, height] of [
      [1000, 562],
      [16, 16],
      [7680, 4320],
      [7680, 16],
      [2048, 858],
    ] as const) {
      const sizes = sizeOptions({ width, height });
      expect(sizes.map(sizeKey).filter((key) => key === `${width}x${height}`)).toHaveLength(1);
      for (const size of sizes) {
        const settings = { ...size, frameRate: FRAME_RATES[0], videoBitrate: 1e6 };
        expect(exportSettingsSchema.safeParse({ ...settings, audioBitrate: 128_000 }).success).toBe(
          true,
        );
      }
    }
  });
});

describe('bitrate', () => {
  const hd = { width: 1920, height: 1080 };
  const thirty = { num: 30, den: 1 };

  it('parte de lo habitual y crece con la imagen y los fps', () => {
    expect(presetBitrate(hd, thirty, 'balanced')).toBe(8_000_000);
    expect(presetBitrate(hd, { num: 60, den: 1 }, 'balanced')).toBe(12_000_000);
    expect(presetBitrate({ width: 1280, height: 720 }, thirty, 'balanced')).toBe(3_900_000);
    expect(presetBitrate({ width: 3840, height: 2160 }, thirty, 'balanced')).toBe(27_900_000);
  });

  it('nunca se sale de los límites', () => {
    for (const size of [{ width: 16, height: 16 }, hd, { width: 7680, height: 4320 }]) {
      for (const frameRate of FRAME_RATES) {
        for (const quality of QUALITIES) {
          const videoBitrate = presetBitrate(size, frameRate, quality);
          const audioBitrate = AUDIO_BITRATE[quality];
          const settings = { ...size, frameRate, videoBitrate, audioBitrate };
          expect(exportSettingsSchema.safeParse(settings).success).toBe(true);
        }
      }
    }
  });

  it('estima el tamaño a partir de los dos bitrates', () => {
    expect(estimateBytes({ videoBitrate: 8_000_000, audioBitrate: 192_000 }, 10)).toBe(10_240_000);
  });
});

it.each([
  ['Mi vídeo', 'Mi vídeo.mp4'],
  ['Boda: Ana/Luis <final>?', 'Boda Ana Luis final.mp4'],
  ['  ..oculto. . ', 'oculto.mp4'],
  ['a\u202E4pm.exe', 'a4pm.exe.mp4'],
  ['con', '_con.mp4'],
  ['///', 'framecut.mp4'],
  ['Cafe\u0301', 'Café.mp4'],
])('el nombre «%s» queda en «%s»', (name, expected) => {
  expect(exportFileName(name)).toBe(expected);
});

it('un nombre largo no parte un emoji ni pasa de lo que admite el sistema', () => {
  const name = exportFileName('🎬'.repeat(120));
  expect(new TextEncoder().encode(name).length).toBeLessThanOrEqual(255);
  expect(name).toMatch(/^(🎬)+\.mp4$/u);
});
