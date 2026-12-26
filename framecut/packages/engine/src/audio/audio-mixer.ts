import { FLICKS_PER_SECOND } from '@framecut/core';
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
  /** Velocidad a la que se lee ya estirado, sin cambiar el tono. 1 si se lee tal cual. */
  stretch: number;
  reader: Promise<AudioReader>;
  usedAt: number;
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

  const voiceFor = ({ clipId, assetId, speed, keepPitch }: AudioSegment): Voice => {
    const stretch = keepPitch ? speed : 1;
    let voice = voices.get(clipId);
    if (voice?.assetId !== assetId || voice.stretch !== stretch) {
      if (voice) close(clipId, voice);
      const reader = openAudio(library, assetId).then((original) =>
        stretch === 1 ? original : createTimeStretch(original, stretch),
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
    // Lo ya estirado se recorre a velocidad normal, y todo cae antes o después según lo que dure.
    const speed = segment.speed / voice.stretch;
    const elapsed = first * sampleFlicks - segment.start;
    const position =
      ((segment.sourceIn / voice.stretch + elapsed * speed) / FLICKS_PER_SECOND) *
      reader.sampleRate;
    const step = (speed * reader.sampleRate) / sampleRate;
    const from = Math.floor(position) - RESAMPLE_MARGIN;
    const to = Math.ceil(position + (last - first) * step) + RESAMPLE_MARGIN;
    const input = await reader.read(from, to);

    const gain = gainReader(segment.gain);
    const level = (index: number) => gain(elapsed + index * sampleFlicks);
    for (const channel of ['left', 'right'] as const) {
      resample(
        input[channel],
        position - from,
        step,
        output[channel],
        first - start,
        last - first,
        level,
      );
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
