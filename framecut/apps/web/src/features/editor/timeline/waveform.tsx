import { useLayoutEffect, useRef } from 'react';
import type { MediaClip } from '@framecut/core';
import { distanceFrom, flicksToSeconds } from '@framecut/core';
import { PEAKS_PER_SECOND } from '@framecut/engine';
import { useLoaded } from '../media/use-loaded';
import { useEditor, useSession } from '../session/session-context';
import { timeToX } from './geometry';
import { toFlicks, toPixels } from './scale';
import { useTimelineView } from './timeline-view';

interface WaveformProps {
  clip: MediaClip;
  className: string;
}

/** Onda del tramo usado. Solo dibuja lo visible: un clip puede medir cientos de miles de píxeles. */
export function Waveform({ clip, className }: WaveformProps) {
  const { media } = useSession();
  const peaks = useLoaded(media.peaks, clip.assetId);
  const zoom = useEditor((state) => state.zoom);
  const { visible } = useTimelineView();
  const ref = useRef<HTMLCanvasElement>(null);

  const clipLeft = timeToX(clip.start, zoom);
  const from = Math.max(0, Math.floor(visible.from - clipLeft));
  const to = Math.min(Math.ceil(toPixels(clip.duration, zoom)), Math.ceil(visible.to - clipLeft));
  const width = Math.max(0, to - from);
  const { sourceIn, speed, ramp } = clip;

  useLayoutEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context || !peaks) return;
    const { width, height } = canvas;
    context.clearRect(0, 0, width, height);
    context.fillStyle = getComputedStyle(canvas).color;
    const pace = { speed, ...(ramp && { ramp }) };
    const peakAt = (x: number) => {
      const source = sourceIn + distanceFrom(pace, sourceIn, toFlicks(from + x, zoom));
      return Math.floor(flicksToSeconds(source) * PEAKS_PER_SECOND);
    };
    let start = peakAt(0);
    for (let x = 0; x < width; x++) {
      const next = peakAt(x + 1);
      const end = Math.max(start + 1, next);
      let peak = 0;
      for (let i = start; i < end; i++) peak = Math.max(peak, peaks[i] ?? 0);
      start = next;
      const bar = Math.max(1, (peak / 255) * height);
      context.fillRect(x, (height - bar) / 2, 1, bar);
    }
  }, [peaks, zoom, from, width, sourceIn, speed, ramp]);

  if (!peaks || width === 0) return null;
  return (
    <canvas
      ref={ref}
      width={width}
      height={40}
      aria-hidden="true"
      style={{ left: from, width }}
      className={className}
    />
  );
}
