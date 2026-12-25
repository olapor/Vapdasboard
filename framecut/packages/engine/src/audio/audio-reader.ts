import { AudioSampleSink } from 'mediabunny';
import type { AudioSample } from 'mediabunny';
import { SourceError } from '../frames/media-library';
import type { MediaLibrary } from '../frames/media-library';
import { toStereo } from './dsp';
import type { StereoBlock } from './dsp';

/** Salto hacia delante, en segundos, a partir del cual se busca en vez de seguir leyendo. */
const MAX_SKIP = 2;
/** Los contenedores redondean las marcas de tiempo: por debajo de esto, dos bloques son contiguos. */
const JOIN = 0.01;

export interface AudioReader {
  sampleRate: number;
  /** Muestras `[from, to)` del original. Fuera de él hay silencio. */
  read: (from: number, to: number) => Promise<StereoBlock>;
  close: () => void;
}

interface Chunk extends StereoBlock {
  start: number;
  end: number;
}

/** Lectura hacia delante del sonido de un archivo. */
export async function openAudio(library: MediaLibrary, assetId: string): Promise<AudioReader> {
  const track = await (await library.input(assetId)).getPrimaryAudioTrack();
  if (!track || !(await track.canDecode())) {
    throw new SourceError({ assetId, reason: 'unreadable' });
  }
  const sink = new AudioSampleSink(track);
  // La frecuencia real la da el decodificador: en HE-AAC es el doble de la que anuncia el archivo.
  const probe = await sink.getSample(await track.getFirstTimestamp());
  const sampleRate = probe?.sampleRate ?? (await track.getSampleRate());
  probe?.close();

  let samples: AsyncIterator<AudioSample, unknown> | undefined;
  let chunks: Chunk[] = [];
  let ended = false;
  /** Desde aquí se conoce todo hasta el último bloque leído. */
  let known = 0;

  const restart = (from: number) => {
    void samples?.return?.();
    chunks = [];
    ended = false;
    known = from;
    samples = sink.samples(Math.max(0, from / sampleRate));
  };

  const readChunk = async () => {
    const result = await samples?.next();
    if (!result || result.done) {
      ended = true;
      return;
    }
    const sample = result.value as AudioSample;
    const channels = Array.from({ length: sample.numberOfChannels }, (_, planeIndex) => {
      const data = new Float32Array(sample.numberOfFrames);
      sample.copyTo(data, { planeIndex, format: 'f32-planar' });
      return data;
    });
    const stamped = Math.round(sample.timestamp * sampleRate);
    const previous = chunks.at(-1)?.end;
    const joined = previous !== undefined && Math.abs(stamped - previous) < JOIN * sampleRate;
    const start = joined ? previous : stamped;
    chunks.push({ ...toStereo(channels), start, end: start + sample.numberOfFrames });
    sample.close();
  };

  return {
    sampleRate,
    async read(from, to) {
      const reached = chunks.at(-1)?.end ?? known;
      const near = ended || from <= reached + MAX_SKIP * sampleRate;
      if (!samples || from < known || !near) restart(from);
      while (!ended && (chunks.at(-1)?.end ?? -Infinity) < to) await readChunk();
      const block = collect(chunks, from, to);
      // El último siempre se conserva: el siguiente bloque se une a él.
      chunks = chunks.filter((chunk, index) => chunk.end > from || index === chunks.length - 1);
      known = from;
      return block;
    },
    close() {
      void samples?.return?.();
      samples = undefined;
      chunks = [];
    },
  };
}

function collect(chunks: readonly Chunk[], from: number, to: number): StereoBlock {
  const left = new Float32Array(to - from);
  const right = new Float32Array(to - from);
  for (const chunk of chunks) {
    const start = Math.max(from, chunk.start);
    const end = Math.min(to, chunk.end);
    if (end <= start) continue;
    left.set(chunk.left.subarray(start - chunk.start, end - chunk.start), start - from);
    right.set(chunk.right.subarray(start - chunk.start, end - chunk.start), start - from);
  }
  return { left, right };
}
