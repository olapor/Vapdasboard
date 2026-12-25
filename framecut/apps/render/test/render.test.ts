import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { flicksToSeconds, frameDuration } from '@framecut/core';
import type { ExportSettings } from '@framecut/core';
import { describe, expect, test } from 'vitest';
import { isFastStart } from '../src/render/verify';
import { exportSettings, mediaClip, project, richProject, title, track } from './documents';
import { engineFrames } from './engine-reference';
import { decode, probe, render, run, temporaryFolder } from './render-helpers';

const NTSC = { num: 30000, den: 1001 };

/**
 * SSIM de la luminancia y PSNR en RGB de cada fotograma, medidos por FFmpeg entre dos vídeos crudos.
 * En RGB, el SSIM castigaría sobre todo el color a media resolución que impone `yuv420p`.
 */
async function compare(actual: Buffer[], expected: Buffer[], size: string) {
  const folder = await temporaryFolder();
  const input = async (name: string, frames: Buffer[]) => {
    const path = join(folder, name);
    await writeFile(path, Buffer.concat(frames));
    return ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', size, '-i', path];
  };
  const inputs = [...(await input('a', actual)), ...(await input('b', expected))];
  const measure = async (filter: 'ssim' | 'psnr', format: string, value: RegExp) => {
    const graph = `[0]format=${format}[a];[1]format=${format}[b];[a][b]${filter}=stats_file=-`;
    const { stdout } = await run('ffmpeg', [
      ...['-v', 'error', ...inputs, '-lavfi', graph, '-f', 'null', '-'],
    ]);
    return stdout
      .trim()
      .split('\n')
      .map((line) => Number(value.exec(line)?.[1]?.replace('inf', 'Infinity')));
  };
  return {
    ssim: await measure('ssim', 'yuv444p', /Y:([\d.]+)/),
    psnr: await measure('psnr', 'gbrp', /psnr_avg:(\S+)/),
  };
}

async function exportedFrames(path: string, { width, height }: ExportSettings): Promise<Buffer[]> {
  // La matriz se indica: FFmpeg supone otra al convertir a RGB si no.
  const filter = 'scale=in_color_matrix=bt709:in_range=tv:out_range=pc:flags=bicubic+accurate_rnd';
  const data = await decode(
    ...['-i', path, '-vf', `${filter},format=rgba`, '-fps_mode', 'passthrough', '-f', 'rawvideo'],
  );
  const bytes = width * height * 4;
  return Array.from({ length: data.length / bytes }, (_, i) =>
    data.subarray(i * bytes, (i + 1) * bytes),
  );
}

test('el archivo es exactamente lo que se pide, también a 29,97 fps', async () => {
  const document = await richProject({ frameRate: { num: 25, den: 1 } });
  const settings = exportSettings({ width: 854, height: 480, frameRate: NTSC });
  const progress: number[] = [];
  const { path, seconds } = await render(document, settings, {
    sources: ['h264-aac', 'claqueta'],
    onProgress: (value) => progress.push(value),
  });
  // 4 s a 30000/1001 son 119,88 fotogramas: el último cubre el final.
  expect(seconds).toBeCloseTo((120 * 1001) / 30000, 9);
  const { streams, format } = await probe(path);
  const [video, audio] = streams;
  expect(streams).toHaveLength(2);
  expect(video).toMatchObject({
    codec_name: 'h264',
    profile: 'High',
    pix_fmt: 'yuv420p',
    width: 854,
    height: 480,
    r_frame_rate: '30000/1001',
    avg_frame_rate: '30000/1001',
    nb_read_frames: '120',
    color_range: 'tv',
    color_space: 'bt709',
    color_transfer: 'bt709',
    color_primaries: 'bt709',
  });
  expect(audio).toMatchObject({
    codec_name: 'aac',
    profile: 'LC',
    sample_rate: '48000',
    channels: 2,
  });
  for (const stream of [video, audio]) {
    expect(Number(stream?.start_time)).toBeCloseTo(0, 3);
    expect(Math.abs(Number(stream?.duration) - seconds)).toBeLessThan(0.022);
  }
  expect(format.format_name).toContain('mp4');
  expect(await isFastStart(path)).toBe(true);
  expect(progress).toEqual(Array.from({ length: 120 }, (_, i) => (i + 1) / 120));
});

test.each([
  { num: 24000, den: 1001 },
  { num: 50, den: 1 },
  { num: 60000, den: 1001 },
])('la frecuencia es la fracción exacta: $num/$den', async (frameRate) => {
  const document = await project([track('text', [title('Hola', 0, 1)])]);
  const { path } = await render(document, exportSettings({ width: 320, height: 180, frameRate }));
  const [video] = (await probe(path)).streams;
  const rate = `${frameRate.num}/${frameRate.den}`;
  expect(video).toMatchObject({ r_frame_rate: rate, avg_frame_rate: rate });
  expect(Number(video?.nb_read_frames)).toBe(Math.ceil(frameRate.num / frameRate.den));
});

test('un solo fotograma, con pista de silencio', async () => {
  const document = await project([track('text', [title('Uno', 0, 0.04)])]);
  const { path } = await render(document, exportSettings());
  const { streams } = await probe(path);
  expect(streams).toMatchObject([
    { codec_name: 'h264', nb_read_frames: '1' },
    { codec_name: 'aac' },
  ]);
});

test('la imagen es la que compone el motor en la vista previa', async () => {
  const document = await richProject();
  // Un ancho que no es múltiplo de cuatro: las filas llevan relleno que no debe verse.
  const settings = exportSettings({ width: 638, videoBitrate: 12_000_000 });
  const { path } = await render(document, settings, { sources: ['h264-aac', 'claqueta'] });
  const exported = await exportedFrames(path, settings);
  expect(exported).toHaveLength(100);

  // Color y título, el principio, la mitad y el final de la transición, y el segundo clip.
  const checked = [0, 12, 30, 41, 50, 57, 75, 99];
  const step = frameDuration(settings.frameRate);
  const expected = await engineFrames(
    document,
    checked.map((index) => index * step),
    settings,
  );
  const at = (offset: number) => checked.map((index) => exported[index + offset] as Buffer);
  const { ssim, psnr } = await compare(at(0), expected, '638x360');
  console.log('SSIM', ssim.join(' '), '· PSNR', psnr.join(' '));
  for (const value of ssim) expect(value).toBeGreaterThan(0.99);
  for (const value of psnr) expect(value).toBeGreaterThan(30);

  // Y es ese fotograma, no el de al lado: en los que hay movimiento, los vecinos se parecen menos.
  const moving = [12, 30, 41, 50];
  const reference = moving.map((index) => expected[checked.indexOf(index)] as Buffer);
  for (const offset of [-1, 1]) {
    const neighbours = moving.map((index) => exported[index + offset] as Buffer);
    const shifted = await compare(neighbours, reference, '638x360');
    moving.forEach((index, i) => {
      expect(shifted.ssim[i], `${index}${offset}`).toBeLessThan(ssim[checked.indexOf(index)] ?? 0);
    });
  }
});

test('los colores planos sobreviven a la conversión', async () => {
  const document = await project([track('video', [mediaClip({ assetId: 'rgb', seconds: 3 })])]);
  const settings = exportSettings({ width: 320, height: 180 });
  const { path } = await render(document, settings, { sources: ['rgb'] });
  const exported = await exportedFrames(path, settings);
  const indexes = [12, 37, 62];
  const step = frameDuration(settings.frameRate);
  const expected = await engineFrames(
    document,
    indexes.map((index) => index * step),
    settings,
  );
  const center = (320 * 90 + 160) * 4;
  indexes.forEach((index, i) => {
    for (let channel = 0; channel < 3; channel++) {
      const actual = exported[index]?.[center + channel] ?? 0;
      const wanted = expected[i]?.[center + channel] ?? 0;
      expect(Math.abs(actual - wanted), `${index}:${channel}`).toBeLessThanOrEqual(3);
    }
  });
});

describe('sincronía', () => {
  /** Instantes en los que algo pasa de estar por debajo del umbral a estar por encima. */
  const onsets = (values: number[], threshold: number) =>
    values.flatMap((value, i) =>
      value >= threshold && (values[i - 1] ?? 0) < threshold ? [i] : [],
    );

  test.each([{ num: 25, den: 1 }, NTSC])(
    'destello y pitido coinciden a $num/$den',
    async (frameRate) => {
      // Desplazada medio segundo y recortada, para que no baste con copiar el original.
      const clip = mediaClip({ assetId: 'claqueta', seconds: 3, at: 0.6 });
      clip.sourceIn = Math.round(clip.sourceIn + clip.duration / 6);
      clip.sourceOut = clip.sourceIn + clip.duration;
      const document = await project([track('video', [clip])]);
      const settings = exportSettings({ width: 320, height: 180, frameRate });
      const { path } = await render(document, settings, { sources: ['claqueta'] });

      const luma = await decode('-i', path, '-vf', 'scale=1:1,format=gray', '-f', 'rawvideo');
      const flashes = onsets([...luma], 128).map(
        (i) => i * flicksToSeconds(frameDuration(frameRate)),
      );
      const pcm = await decode('-i', path, '-ac', '1', '-ar', '48000', '-f', 'f32le');
      const loud: number[] = [];
      for (let at = 0; at + 192 <= pcm.length; at += 192) {
        let peak = 0;
        for (let i = at; i < at + 192; i += 4) peak = Math.max(peak, Math.abs(pcm.readFloatLE(i)));
        loud.push(peak); // Un milisegundo.
      }
      const beeps = onsets(loud, 0.2).map((i) => i / 1000);

      // El original destella en cada segundo; aquí empieza en su medio segundo, colocado en 0,6.
      const expected = [1.1, 2.1, 3.1];
      expect(flashes).toHaveLength(3);
      expect(beeps).toHaveLength(3);
      const frame = frameRate.den / frameRate.num;
      expected.forEach((time, i) => {
        expect(Math.abs((beeps[i] ?? 0) - time)).toBeLessThan(0.004);
        const late = (flashes[i] ?? 0) - time;
        expect(late).toBeGreaterThan(-0.002);
        expect(late).toBeLessThan(frame + 0.002);
      });
      console.log(
        `pitidos ${beeps.join(' ')} · destellos ${flashes.map((t) => t.toFixed(3)).join(' ')}`,
      );
    },
  );
});
