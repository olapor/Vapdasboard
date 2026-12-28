import { FLICKS_PER_SECOND, rampElapsed, rampSource } from '@framecut/core';
import type { AudioSegment } from '@framecut/core';
import { asSourceError, createMediaLibrary } from '../frames/media-library';
import type { LoadMedia, SourceProblem } from '../frames/media-library';
import { openAudio } from './audio-reader';
import type { AudioReader } from './audio-reader';
import { gainReader, resample, RESAMPLE_MARGIN } from './dsp';
import type { StereoBlock } from './dsp';
import { createTimeStretch } from './time-stretch';

/** Mezclas seguidas sin usar un archivo antes de cerrar su decodificador. */
const IDLE_MIXES = 50;

export interface AudioMix extends StereoBlock {
  problems: SourceProblem[];
}

export interface AudioMixer {
  /**
   * Mezcla en estéreo `count` muestras de la timeline a partir de la muestra `start`. Las llamadas
   * deben ir de una en una; en orden creciente se decodifica cada archivo una sola vez.
   *
   * No limita los picos: por encima de 1 se recortan al reproducir o al codificar.
   */
  mix: (
    segments: readonly AudioSegment[],
    sampleRate: number,
    start: number,
    count: number,
  ) => Promise<AudioMix>;
  dispose: () => void;
}

interface Voice {
  assetId: string;
  /** Con qué ritmo se estira para no cambiar el tono. `undefined` si se lee tal cual. */
  stretch: string | undefined;
  reader: Promise<AudioReader>;
  usedAt: number;
}

/** Muestras seguidas que se leen con el mismo paso dentro de una curva de velocidad. */
const RAMP_RUN = 64;

/** Identifica el estirado: si no cambia, se sigue leyendo por donde iba. */
function stretchOf({ speed, ramp, keepPitch }: AudioSegment): string | undefined {
  if (!keepPitch || (!ramp && speed === 1)) return undefined;
  return ramp ? JSON.stringify(ramp) : String(speed);
}

/** Segundo del original que corresponde a cada segundo de lo ya estirado. */
const stretchedSource = ({ speed, ramp }: AudioSegment) =>
  ramp
    ? (seconds: number) => rampSource(ramp, seconds * FLICKS_PER_SECOND) / FLICKS_PER_SECOND
    : (seconds: number) => seconds * speed;

/**
 * Segundo por el que se lee al cabo de un tiempo del tramo. Lo ya estirado se recorre a velocidad normal, y
 * todo cae antes o después según lo que dure.
 */
function readingPosition(
  { sourceIn, speed, ramp }: AudioSegment,
  elapsed: number,
  stretched: boolean,
): number {
  if (!ramp) {
    const position = stretched ? sourceIn / speed + elapsed : sourceIn + elapsed * speed;
    return position / FLICKS_PER_SECOND;
  }
  const position = rampElapsed(ramp, sourceIn) + elapsed;
  return (stretched ? position : rampSource(ramp, position)) / FLICKS_PER_SECOND;
}

/** Mezcla el sonido del proyecto con aritmética propia: suena igual en la vista previa y exportado. */
export function createAudioMixer(load: LoadMedia): AudioMixer {
  const library = createMediaLibrary(load);
  // Una lectura por clip: dos clips del mismo archivo avanzan por sitios distintos.
  const voices = new Map<string, Voice>();
  let mixes = 0;

  const close = (clipId: string, voice: Voice) => {
    voices.delete(clipId);
    voice.reader.then(
      (reader) => reader.close(),
      () => undefined,
    );
  };

  const voiceFor = (segment: AudioSegment): Voice => {
    const { clipId, assetId } = segment;
    const stretch = stretchOf(segment);
    let voice = voices.get(clipId);
    if (voice?.assetId !== assetId || voice.stretch !== stretch) {
      if (voice) close(clipId, voice);
      const reader = openAudio(library, assetId).then((original) =>
        stretch === undefined ? original : createTimeStretch(original, stretchedSource(segment)),
      );
      voice = { assetId, stretch, reader, usedAt: mixes };
      voices.set(clipId, voice);
    }
    voice.usedAt = mixes;
    return voice;
  };

  const addSegment = async (
    segment: AudioSegment,
    sampleRate: number,
    start: number,
    output: StereoBlock,
  ) => {
    const sampleFlicks = FLICKS_PER_SECOND / sampleRate;
    const count = output.left.length;
    const first = Math.max(start, Math.ceil(segment.start / sampleFlicks));
    const last = Math.min(
      start + count,
      Math.ceil((segment.start + segment.duration) / sampleFlicks),
    );
    if (last <= first) return;

    const voice = voiceFor(segment);
    const reader = await voice.reader;
    const position = (index: number) =>
      readingPosition(segment, elapsed + index * sampleFlicks, voice.stretch !== undefined) *
      reader.sampleRate;
    const elapsed = first * sampleFlicks - segment.start;
    const total = last - first;
    const origin = position(0);
    const from = Math.floor(origin) - RESAMPLE_MARGIN;
    const to = Math.ceil(position(total)) + RESAMPLE_MARGIN;
    const input = await reader.read(from, to);

    const gain = gainReader(segment.gain);
    // Con una curva, el paso cambia en cada muestra: en tramos tan cortos se puede tomar por constante.
    const run = segment.ramp && voice.stretch === undefined ? RAMP_RUN : total;
    for (let done = 0; done < total; done += run) {
      const count = Math.min(run, total - done);
      const at = position(done);
      const step = (position(done + count) - at) / count;
      const level = (index: number) => gain(elapsed + (done + index) * sampleFlicks);
      for (const channel of ['left', 'right'] as const) {
        const offset = first - start + done;
        resample(input[channel], at - from, step, output[channel], offset, count, level);
      }
    }
  };

  return {
    async mix(segments, sampleRate, start, count) {
      mixes++;
      const output = { left: new Float32Array(count), right: new Float32Array(count) };
      const problems: SourceProblem[] = [];
      for (const segment of segments) {
        try {
          await addSegment(segment, sampleRate, start, output);
        } catch (error) {
          // La voz fallida se conserva: así no se intenta abrir otra vez en cada bloque.
          problems.push(asSourceError(segment.assetId, error).problem);
        }
      }
      for (const [clipId, voice] of voices) {
        if (mixes - voice.usedAt > IDLE_MIXES) close(clipId, voice);
      }
      return { ...output, problems };
    },
    dispose() {
      for (const [clipId, voice] of voices) close(clipId, voice);
      library.dispose();
    },
  };
}
