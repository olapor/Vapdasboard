import {
  AudioSample,
  AudioSampleSink,
  AudioSampleSource,
  BufferSource,
  BufferTarget,
  EncodedAudioPacketSource,
  Input,
  MP4,
  Mp4OutputFormat,
  NullTarget,
  Output,
  Quality,
} from 'mediabunny';
import type { StereoBlock } from '../audio/dsp';
import { ExportError } from './export-error';
import { findLag } from './find-lag';

/** Muestras por paquete en AAC-LC. */
const PACKET = 1024;

export interface AacConfig {
  sampleRate: number;
  /** En bits por segundo. */
  bitrate: number;
}

export interface AacEncoder {
  /** Pista para el archivo de salida. */
  source: EncodedAudioPacketSource;
  /** Cota de paquetes, para reservar sitio al índice. */
  maximumPacketCount: number;
  /** Muestras seguidas. Lo que pase de 1 se recorta. */
  add: (block: StereoBlock) => Promise<void>;
  finish: () => Promise<void>;
  cancel: () => Promise<void>;
}

/**
 * Codifica `total` muestras en estéreo. Todo codificador AAC antepone un silencio que no siempre
 * declara; aquí se mide y se descuenta en las marcas de tiempo, y el archivo lo recorta al abrirse.
 */
export async function createAacEncoder(config: AacConfig, total: number): Promise<AacEncoder> {
  const { sampleRate } = config;
  const delay = await prepareEncoder(config);
  const source = new EncodedAudioPacketSource('aac');
  let written = Promise.resolve();
  let position = 0;

  const encoder = new AudioSampleSource({
    ...encodingOptions(config),
    onEncodedPacket(packet, meta) {
      const start = Math.round(packet.timestamp * sampleRate) - delay;
      // El último paquete se completa con silencio: solo se declara lo que dura el proyecto.
      const length = Math.min(PACKET, total - start);
      if (length <= 0) return;
      const placed = packet.clone({
        timestamp: start / sampleRate,
        duration: length / sampleRate,
      });
      written = written.then(() => source.add(placed, meta));
      written.catch(() => undefined); // Lo recoge quien espere el siguiente bloque.
    },
  });
  // El codificador necesita un archivo al que estar unido; los paquetes se recogen antes de llegar.
  const relay = new Output({
    format: new Mp4OutputFormat({ fastStart: 'fragmented' }),
    target: new NullTarget(),
  });
  relay.addAudioTrack(encoder);
  await relay.start();

  const add = async ({ left, right }: StereoBlock) => {
    const sample = stereoSample(left, right, sampleRate, position);
    position += left.length;
    await encoder.add(sample);
    sample.close();
    await written;
  };

  return {
    source,
    maximumPacketCount: Math.ceil((total + delay) / PACKET) + 8,
    add,
    async finish() {
      if (delay > 0) {
        // Empuja fuera del codificador lo que aún retiene.
        const silence = new Float32Array(delay + PACKET);
        await add({ left: silence, right: silence });
      }
      encoder.close();
      await relay.finalize();
      await written;
      source.close();
    },
    cancel: () => cancelOutput(relay),
  };
}

/** Suelta los codificadores si no ha llegado a terminar. */
export async function cancelOutput(output: Output): Promise<void> {
  if (output.state !== 'finalized') await output.cancel();
}

const encodingOptions = ({ bitrate }: AacConfig) => ({
  codec: 'aac' as const,
  quality: new Quality({ bitrate }),
});

function stereoSample(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  position: number,
): AudioSample {
  const data = new Float32Array(left.length + right.length);
  const clip = (value: number) => Math.min(1, Math.max(-1, value));
  left.forEach((value, i) => (data[i] = clip(value)));
  right.forEach((value, i) => (data[left.length + i] = clip(value)));
  return new AudioSample({
    data,
    format: 'f32-planar',
    numberOfChannels: 2,
    sampleRate,
    timestamp: position / sampleRate,
  });
}

/** Elige el codificador y devuelve su retardo sin declarar, en muestras. */
async function prepareEncoder(config: AacConfig): Promise<number> {
  if (await supportsNatively(config)) {
    const delay = await measureDelay(config).catch(() => undefined);
    // Sin saber cuánto retrasa el sonido no se puede sincronizar: se usa el otro.
    if (delay !== undefined) return delay;
  }
  try {
    const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
    registerAacEncoder();
    return 0; // Este sí declara su retardo, con marcas de tiempo negativas.
  } catch (error) {
    throw new ExportError('unsupported-audio', '', error);
  }
}

async function supportsNatively({ sampleRate, bitrate }: AacConfig): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined') return false;
  const config = { codec: 'mp4a.40.2', sampleRate, bitrate, numberOfChannels: 2 };
  return AudioEncoder.isConfigSupported(config).then(
    (support) => support.supported === true,
    () => false,
  );
}

const PROBE_START = 8 * PACKET;
const PROBE_LENGTH = 4 * PACKET;

/** Codifica un barrido de tonos, lo vuelve a leer del archivo y mira dónde ha quedado. */
async function measureDelay(config: AacConfig): Promise<number | undefined> {
  const { sampleRate } = config;
  const sweep = Float32Array.from({ length: PROBE_LENGTH }, (_, i) => {
    const seconds = i / sampleRate;
    return 0.5 * Math.sin(2 * Math.PI * (300 + 20_000 * seconds) * seconds);
  });
  const samples = new Float32Array(20 * PACKET);
  samples.set(sweep, PROBE_START);

  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat(), target });
  const encoder = new AudioSampleSource(encodingOptions(config));
  output.addAudioTrack(encoder);
  await output.start();
  await encoder.add(stereoSample(samples, samples, sampleRate, 0));
  await output.finalize();
  if (!target.buffer) return undefined;

  const input = new Input({ source: new BufferSource(target.buffer), formats: [MP4] });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) return undefined;
    const recorded = new Float32Array(samples.length);
    for await (const sample of new AudioSampleSink(track).samples()) {
      const data = new Float32Array(sample.numberOfFrames);
      sample.copyTo(data, { planeIndex: 0, format: 'f32-planar' });
      const start = Math.round(sample.timestamp * sampleRate);
      data.forEach((value, i) => (recorded[start + i] = value));
      sample.close();
    }
    return findLag(sweep, recorded, PROBE_START, 6 * PACKET);
  } finally {
    input.dispose();
  }
}
