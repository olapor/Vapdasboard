import { describe, expect, it } from 'vitest';
import { SourceError } from '../frames/media-library';
import { RenderError } from '../render/compositor';
import { asExportError, ExportError } from './export-error';
import { findLag } from './find-lag';
import { h264Codecs, h264Level } from './video-encoding';

const settings = (width: number, height: number, fps: number, megabits: number) => ({
  width,
  height,
  frameRate: { num: fps, den: 1 },
  videoBitrate: megabits * 1_000_000,
});

describe('nivel de H.264', () => {
  it.each([
    [640, 360, 30, 2, 0x1e],
    [1280, 720, 30, 5, 0x1f],
    [1280, 720, 60, 8, 0x20],
    [1920, 1080, 30, 8, 0x28],
    [1920, 1080, 30, 30, 0x29],
    [1080, 1920, 60, 12, 0x2a],
    [3840, 2160, 30, 40, 0x33],
    [3840, 2160, 60, 60, 0x34],
    [7680, 4320, 60, 100, 0x3d],
  ])('%i×%i a %i fps y %i Mb/s', (width, height, fps, megabits, level) => {
    expect(h264Level(settings(width, height, fps, megabits))).toBe(level);
  });

  it('una imagen muy alargada también cuenta por su lado', () => {
    // Los mismos macrobloques que 640×360, pero demasiado ancha para ese nivel.
    expect(h264Level(settings(7680, 16, 30, 2))).toBe(0x33);
  });

  it('prefiere el mejor perfil', () => {
    expect(h264Codecs(settings(1920, 1080, 25, 8))).toEqual([
      'avc1.640028',
      'avc1.4d0028',
      'avc1.42e028',
    ]);
  });
});

describe('retardo del codificador', () => {
  const sweep = Float32Array.from({ length: 512 }, (_, i) => Math.sin(i * (0.05 + i * 0.0004)));
  const recorded = (at: number, gain = 1) => {
    const data = new Float32Array(4000);
    sweep.forEach((value, i) => (data[at + i] = value * gain));
    return data;
  };

  it('lo encuentra en cualquier sentido, aunque cambie el volumen', () => {
    expect(findLag(sweep, recorded(1300, 0.7), 1000, 600)).toBe(300);
    expect(findLag(sweep, recorded(900), 1000, 600)).toBe(-100);
    expect(findLag(sweep, recorded(1000), 1000, 600)).toBe(0);
  });

  it('no se inventa uno si la señal no está', () => {
    expect(findLag(sweep, new Float32Array(4000), 1000, 600)).toBeUndefined();
    const other = Float32Array.from({ length: 4000 }, (_, i) => Math.sin(i * 1.7));
    expect(findLag(sweep, other, 1000, 600)).toBeUndefined();
  });
});

it('cada fallo se traduce a su código', () => {
  const code = (error: unknown) => {
    const known = asExportError(error);
    return [known.code, known.detail];
  };
  expect(code(new SourceError({ assetId: 'a', reason: 'missing' }))).toEqual([
    'source-missing',
    'a',
  ]);
  expect(code(new RenderError('context-lost'))).toEqual(['graphics-lost', '']);
  expect(code(new DOMException('', 'QuotaExceededError'))).toEqual(['storage-full', '']);
  expect(code(new Error('otro'))).toEqual(['failed', '']);
  const own = new ExportError('empty');
  expect(asExportError(own)).toBe(own);
});
