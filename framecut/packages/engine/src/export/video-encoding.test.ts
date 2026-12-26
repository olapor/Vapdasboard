import { afterEach, expect, it, vi } from 'vitest';
import { findVideoEncoding } from './video-encoding';

const SETTINGS = {
  width: 1920,
  height: 1080,
  frameRate: { num: 60, den: 1 },
  videoBitrate: 12_000_000,
};

/** Un navegador con chip de vídeo (o no), que puede fallar justo al codificar. */
function fakeEncoder(hardware: 'none' | 'works' | 'fails') {
  class Encoder {
    state = 'unconfigured';
    readonly #output: () => void;
    constructor({ output }: { output: () => void }) {
      this.#output = output;
    }
    static isConfigSupported({ hardwareAcceleration, bitrateMode }: VideoEncoderConfig) {
      if (hardwareAcceleration !== 'prefer-hardware') return Promise.resolve({ supported: true });
      return Promise.resolve({ supported: hardware !== 'none' && bitrateMode === 'constant' });
    }
    configure() {
      this.state = 'configured';
    }
    encode() {
      if (hardware === 'works') this.#output();
    }
    flush() {
      return hardware === 'fails' ? Promise.reject(new Error('fallo')) : Promise.resolve();
    }
    close() {
      this.state = 'closed';
    }
  }
  vi.stubGlobal('VideoEncoder', Encoder);
  vi.stubGlobal(
    'VideoFrame',
    class {
      close() {
        return undefined;
      }
    },
  );
}

afterEach(() => vi.unstubAllGlobals());

it('usa el chip de vídeo aunque no admita el modo preferido', async () => {
  fakeEncoder('works');
  expect(await findVideoEncoding(SETTINGS)).toMatchObject({
    hardwareAcceleration: 'prefer-hardware',
    bitrateMode: 'constant',
  });
});

it.each(['none', 'fails'] as const)(
  'sin chip que funcione (%s), decide el navegador',
  async (state) => {
    fakeEncoder(state);
    expect(await findVideoEncoding(SETTINGS)).toMatchObject({
      hardwareAcceleration: 'no-preference',
      bitrateMode: 'variable',
    });
  },
);
