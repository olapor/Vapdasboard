import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FLICKS_PER_SECOND } from '@framecut/core';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { validateMedia } from '../src';
import type { MediaSource } from '../src';
import { createDemuxProbe } from '../src/media/demux-probe';
import { createFfprobe } from './ffprobe';

const VIDEO = '-f lavfi -i testsrc=s=320x180:r=30:d=1 -f lavfi -i sine=d=1';
const H264 = '-c:v libx264 -preset ultrafast -pix_fmt yuv420p -c:a aac';

/** Archivos de verdad, creados con FFmpeg al empezar. */
const RECIPES: [name: string, arguments_: string][] = [
  ['video.mp4', `${VIDEO} ${H264}`],
  ['girado.mp4', '-display_rotation 90 -i video.mp4 -c copy'],
  [
    'anamorfico.mp4',
    '-f lavfi -i testsrc=s=720x576:d=1,setsar=64/45 -c:v libx264 -pix_fmt yuv420p',
  ],
  ['musica.mp3', '-f lavfi -i sine=d=2'],
  ['musica.m4a', '-f lavfi -i sine=d=2 -c:a aac'],
  ['musica.wav', '-f lavfi -i sine=d=2'],
  ['musica.flac', '-f lavfi -i sine=d=2'],
  ['musica.ogg', '-f lavfi -i sine=d=2 -c:a libopus'],
  ['musica.aac', '-f lavfi -i sine=d=2'],
  ['foto.png', '-f lavfi -i testsrc=s=64x48 -frames:v 1'],
  ['foto.jpg', '-f lavfi -i testsrc=s=64x48 -frames:v 1'],
  ['foto.webp', '-f lavfi -i testsrc=s=64x48 -frames:v 1'],
  ['sin-perdida.webp', '-f lavfi -i testsrc=s=64x48 -frames:v 1 -lossless 1'],
  ['foto.avif', '-f lavfi -i testsrc=s=64x48 -frames:v 1 -still-picture 1'],
  ['animado.gif', '-f lavfi -i testsrc=s=64x48:d=1'],
  ['antiguo.mp4', `${VIDEO} -c:v mpeg4 -c:a aac`],
];

const PROBES = [
  { reader: 'ffprobe', probe: createFfprobe() },
  { reader: 'el lector propio', probe: createDemuxProbe() },
];

describe.skipIf(!inject('ffprobe')).each(PROBES)('análisis con $reader', ({ reader, probe }) => {
  let folder: string;
  const onlyFfprobe = it.skipIf(reader !== 'ffprobe');

  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), 'framecut-medios-'));
    for (const [name, recipe] of RECIPES) {
      execFileSync('ffmpeg', ['-v', 'error', '-y', ...recipe.split(' '), name], { cwd: folder });
    }
    // Una grabación del navegador: escrita sin poder volver atrás, así que no lleva duración.
    const live = `-v error ${VIDEO} -c:v libvpx -c:a libopus -live 1 -f webm pipe:1`;
    writeFileSync(join(folder, 'grabacion.webm'), execFileSync('ffmpeg', live.split(' ')));
    const video = readFileSync(join(folder, 'video.mp4'));
    writeFileSync(join(folder, 'cortado.mp4'), video.subarray(0, video.length / 2));
    writeFileSync(
      join(folder, 'cortada.png'),
      readFileSync(join(folder, 'foto.png')).subarray(0, 40),
    );
    writeFileSync(join(folder, 'lista.mp4'), '#EXTM3U\n#EXTINF:1,\nhttp://127.0.0.1/x.ts\n');
    writeFileSync(join(folder, 'concat.mp4'), "ffconcat version 1.0\nfile '/etc/passwd'\n");
    writeFileSync(join(folder, 'dibujo.png'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    writeFileSync(join(folder, 'vacio.mp4'), '');
  });
  afterAll(() => {
    rmSync(folder, { recursive: true });
  });

  const open = (name: string): MediaSource => {
    const content = readFileSync(join(folder, name));
    const read = (start: number, end: number) => Promise.resolve(content.subarray(start, end));
    return { bytes: content.length, read };
  };
  const validate = (
    name: string,
    options: { maxSeconds?: number; expectedBytes?: number } = {},
  ) => {
    const file = open(name);
    return validateMedia({ ...file, expectedBytes: file.bytes, maxSeconds: 60, ...options }, probe);
  };

  it('describe un vídeo con la forma del documento', async () => {
    expect(await validate('video.mp4')).toEqual({
      ok: true,
      contentType: 'video/mp4',
      media: {
        kind: 'video',
        bytes: statSync(join(folder, 'video.mp4')).size,
        duration: FLICKS_PER_SECOND,
        width: 320,
        height: 180,
        averageFrameRate: 30,
        videoCodec: 'h264',
        audio: { codec: 'aac', channels: 1, sampleRate: 44100 },
      },
    });
  });

  it('aplica el giro y la proporción de píxel', async () => {
    expect(await validate('girado.mp4')).toMatchObject({ media: { width: 180, height: 320 } });
    expect(await validate('anamorfico.mp4')).toMatchObject({ media: { width: 1024, height: 576 } });
  });

  it('mide una grabación del navegador que no declara su duración', async () => {
    const result = await validate('grabacion.webm');
    if (!result.ok || result.media.kind !== 'video') throw new Error('Tenía que ser un vídeo');
    expect(result.media.duration / FLICKS_PER_SECOND).toBeCloseTo(1, 1);
    expect(await validate('grabacion.webm', { maxSeconds: 0.5 })).toMatchObject({
      reason: 'too-long',
    });
  });

  it.each([
    ['musica.mp3', 'audio/mpeg'],
    ['musica.m4a', 'audio/mp4'],
    ['musica.wav', 'audio/wav'],
    ['musica.flac', 'audio/flac'],
    ['musica.ogg', 'audio/ogg'],
    ['musica.aac', 'audio/aac'],
  ])('%s es sonido', async (name, contentType) => {
    const result = await validate(name);
    expect(result).toMatchObject({ ok: true, contentType, media: { kind: 'audio' } });
  });

  it.each(['foto.png', 'foto.jpg', 'foto.webp', 'sin-perdida.webp', 'foto.avif', 'animado.gif'])(
    '%s es imagen',
    async (name) => {
      const media = { kind: 'image', width: 64, height: 48 };
      expect(await validate(name)).toMatchObject({ ok: true, media });
    },
  );

  it.each([
    ['lista.mp4', 'unsupported-format'],
    ['concat.mp4', 'unsupported-format'],
    ['dibujo.png', 'unsupported-format'],
    ['vacio.mp4', 'unsupported-format'],
    ['antiguo.mp4', 'unsupported-codec'],
    ['cortado.mp4', 'damaged'],
    ['cortada.png', 'damaged'],
  ])('%s se rechaza: %s', async (name, reason) => {
    expect(await validate(name)).toEqual({ ok: false, reason });
  });

  it('aplica duración y tamaño', async () => {
    expect(await validate('video.mp4', { maxSeconds: 0.5 })).toMatchObject({ reason: 'too-long' });
    const wrong = await validate('video.mp4', { expectedBytes: 5 });
    expect(wrong).toMatchObject({ reason: 'size-mismatch' });
  });

  it('una lista de reproducción no se abre ni pidiéndoselo al lector', async () => {
    expect(await probe.inspect(open('lista.mp4'), 'mov', false)).toBeUndefined();
    expect(await probe.inspect(open('concat.mp4'), 'mov', false)).toBeUndefined();
  });

  it('no poder leer el archivo es un fallo del servicio, no un archivo dañado', async () => {
    const { bytes } = open('video.mp4');
    const read = () => Promise.reject(new Error('sin red'));
    await expect(probe.inspect({ bytes, read }, 'mov', false)).rejects.toThrow('sin red');
  });

  onlyFfprobe(
    'corta un proceso que no termina, sin intérprete y sin las claves del entorno',
    async () => {
      const script = join(folder, 'lento.sh');
      writeFileSync(script, `#!/bin/sh\nenv > "${folder}/entorno"\nexec sleep 30\n`, {
        mode: 0o755,
      });
      process.env['R2_SECRET_ACCESS_KEY'] = 'no-debe-verse';
      const started = Date.now();
      const slow = createFfprobe({ binary: script, timeoutMs: 300 });
      expect(await slow.inspect(open('video.mp4'), 'mov', false)).toBeUndefined();
      delete process.env['R2_SECRET_ACCESS_KEY'];
      expect(Date.now() - started).toBeLessThan(5000);
      expect(readFileSync(join(folder, 'entorno'), 'utf8')).not.toContain('no-debe-verse');
    },
  );

  onlyFfprobe('si falta ffprobe es un error del servidor, no un archivo dañado', async () => {
    const absent = createFfprobe({ binary: join(folder, 'no-existe') });
    await expect(absent.inspect(open('video.mp4'), 'mov', false)).rejects.toThrow('ENOENT');
  });
});
