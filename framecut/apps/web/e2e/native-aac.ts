import { spawnSync } from 'node:child_process';
import type { Page } from '@playwright/test';

/** Muestras de silencio que anteponen los codificadores AAC de Apple, y que no declaran. */
export const HIDDEN_DELAY = 2112;
/** Lo que FFmpeg ya antepone por su cuenta. */
const FFMPEG_DELAY = 1024;

function encode(base64: string, sampleRate: number): string {
  const silence = Buffer.alloc((HIDDEN_DELAY - FFMPEG_DELAY) * 2 * 4);
  const { stdout } = spawnSync(
    'ffmpeg',
    [
      ...['-v', 'error', '-f', 'f32le', '-ar', String(sampleRate), '-ac', '2', '-i', '-'],
      ...['-c:a', 'aac', '-b:a', '192k', '-f', 'adts', '-'],
    ],
    { input: Buffer.concat([silence, Buffer.from(base64, 'base64')]), maxBuffer: 2 ** 28 },
  );
  return stdout.toString('base64');
}

/**
 * Chromium para Linux no trae codificador AAC. Aquí se le da uno que se comporta como los de macOS y
 * Windows: el sonido sale retrasado y las marcas de tiempo no lo dicen. Codifica FFmpeg, de verdad.
 * Devuelve cuántas veces se ha usado.
 */
export async function installNativeAac(page: Page): Promise<() => number> {
  let calls = 0;
  await page.exposeFunction('encodeAac', (base64: string, sampleRate: number) => {
    calls++;
    return encode(base64, sampleRate);
  });
  await page.evaluate(() => {
    const host = window as unknown as {
      encodeAac: (base64: string, sampleRate: number) => Promise<string>;
    };
    class NativeEncoder extends EventTarget {
      static isConfigSupported = (config: AudioEncoderConfig) =>
        Promise.resolve({ supported: config.codec === 'mp4a.40.2', config });
      state = 'unconfigured';
      encodeQueueSize = 0;
      private blocks: Float32Array[] = [];
      private sampleRate = 0;
      constructor(private readonly init: AudioEncoderInit) {
        super();
      }
      configure({ sampleRate }: AudioEncoderConfig) {
        this.sampleRate = sampleRate;
        this.state = 'configured';
      }
      encode(audio: AudioData) {
        const interleaved = new Float32Array(audio.numberOfFrames * 2);
        for (const planeIndex of [0, 1]) {
          const plane = new Float32Array(audio.numberOfFrames);
          audio.copyTo(plane, { planeIndex, format: 'f32-planar' });
          plane.forEach((value, i) => (interleaved[i * 2 + planeIndex] = value));
        }
        this.blocks.push(interleaved);
      }
      async flush() {
        const bytes = new Uint8Array(await new Blob(this.blocks as BlobPart[]).arrayBuffer());
        this.blocks = [];
        let binary = '';
        for (let i = 0; i < bytes.length; i += 8192) {
          binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
        }
        const adts = Uint8Array.from(
          atob(await host.encodeAac(btoa(binary), this.sampleRate)),
          (character) => character.charCodeAt(0),
        );
        const duration = (1024 / this.sampleRate) * 1e6;
        for (let at = 0, index = 0; at < adts.length; index++) {
          const [a = 0, b = 0, c = 0] = adts.subarray(at + 3, at + 6);
          const length = ((a & 3) << 11) | (b << 3) | (c >> 5);
          const chunk = new EncodedAudioChunk({
            type: 'key',
            timestamp: Math.round(index * duration),
            duration: Math.round(duration),
            data: adts.slice(at + 7, at + length),
          });
          const decoderConfig = {
            codec: 'mp4a.40.2',
            sampleRate: this.sampleRate,
            numberOfChannels: 2,
            // AAC-LC, 48 kHz, estéreo.
            description: new Uint8Array([0x11, 0x90]),
          };
          this.init.output(chunk, index === 0 ? { decoderConfig } : undefined);
          at += length;
        }
      }
      close() {
        this.state = 'closed';
      }
    }
    Object.assign(window, { AudioEncoder: NativeEncoder });
  });
  return () => calls;
}
