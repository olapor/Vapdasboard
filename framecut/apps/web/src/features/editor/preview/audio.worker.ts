import { createAudioMixer } from '@framecut/engine';
import type { SourceProblem, StereoBlock } from '@framecut/engine';
import type { AudioSegment } from '@framecut/core';
import { mediaStore } from '@/data';

export type MixRequest =
  | { type: 'segments'; segments: AudioSegment[]; sampleRate: number }
  /** Posiciones en muestras desde el principio de la timeline. */
  | { type: 'mix'; id: number; start: number; count: number };

export interface MixResponse extends StereoBlock {
  id: number;
  problems: SourceProblem[];
}

const mixer = createAudioMixer(async (assetId) => (await mediaStore.get(assetId))?.file);
let segments: AudioSegment[] = [];
let sampleRate = 48000;
let queue = Promise.resolve();

self.onmessage = ({ data }: MessageEvent<MixRequest>) => {
  // En orden: cada mezcla debe usar los clips que había cuando se pidió.
  queue = queue.then(async () => {
    if (data.type === 'segments') {
      ({ segments, sampleRate } = data);
      return;
    }
    const mix = await mixer.mix(segments, sampleRate, data.start, data.count);
    const response: MixResponse = { id: data.id, ...mix };
    self.postMessage(response, { transfer: [mix.left.buffer, mix.right.buffer] });
  });
};
