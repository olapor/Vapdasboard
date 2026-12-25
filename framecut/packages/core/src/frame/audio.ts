import { clipEnd } from '../project/clip';
import type { MediaClip } from '../project/clip';
import { valueAt } from '../project/keyframes';
import type { ProjectDocument, Track } from '../project/schema';
import { transitionWindow } from '../project/transition';
import type { FrameRate } from '../time';
import { sampleCurve } from './sample-curve';

/** Tramo de sonido colocado en la timeline. Tiempos en flicks. */
export interface AudioSegment {
  clipId: string;
  assetId: string;
  start: number;
  duration: number;
  sourceIn: number;
  speed: number;
  /** Volumen a lo largo del tramo, con tiempos relativos a su inicio. Se interpola en línea recta. */
  gain: readonly GainPoint[];
}

export interface GainPoint {
  time: number;
  /** 1 es el volumen original. */
  value: number;
}

/** Todo lo que suena en el proyecto. Lo usan la vista previa y la exportación. */
export function audioSegments(document: ProjectDocument): AudioSegment[] {
  return document.tracks
    .filter((track) => !track.muted)
    .flatMap((track) =>
      track.clips.flatMap((clip) => {
        const asset = clip.kind === 'media' ? document.assets[clip.assetId] : undefined;
        if (clip.kind !== 'media' || !asset || asset.kind === 'image' || !asset.audio) return [];
        return [
          clipSegment(clip, asset.duration, crossfades(track, clip, document.settings.frameRate)),
        ];
      }),
    );
}

interface Interval {
  start: number;
  end: number;
}

interface Crossfades {
  in: Interval | undefined;
  out: Interval | undefined;
}

function crossfades(track: Track, clip: MediaClip, rate: FrameRate): Crossfades {
  const incoming = track.transitions.find(({ to }) => to === clip.id);
  const outgoing = track.transitions.find(({ from }) => from === clip.id);
  return {
    in: incoming && transitionWindow(clip.start, incoming.duration, rate),
    out: outgoing && transitionWindow(clipEnd(clip), outgoing.duration, rate),
  };
}

/**
 * En una transición el sonido se alarga más allá del clip, mientras al original le quede. Si no le
 * queda, el fundido termina donde se acaba: así nunca se corta de golpe.
 */
function clipSegment(clip: MediaClip, sourceDuration: number, fades: Crossfades): AudioSegment {
  const { id: clipId, assetId, speed } = clip;
  const end = clipEnd(clip);
  const before = Math.floor(clip.sourceIn / speed);
  const after = Math.max(0, Math.floor((sourceDuration - clip.sourceIn) / speed) - clip.duration);
  const from = fades.in ? Math.max(fades.in.start, clip.start - before) : clip.start;
  const to = fades.out ? Math.min(fades.out.end, end + after) : end;
  const fadeIn = fades.in && { start: from, end: fades.in.end };
  const fadeOut = fades.out && { start: fades.out.start, end: to };

  const gainAt = (time: number) =>
    valueAt(clip, 'volume', time) *
    ramp(time - clip.start, clip.audio.fadeIn) *
    ramp(end - time, clip.audio.fadeOut) *
    equalPower(time, fadeIn) *
    equalPower(time, fadeOut && { start: fadeOut.end, end: fadeOut.start });

  const corners = [
    ...(clip.keyframes.volume ?? []).map((keyframe) => clip.start + keyframe.time),
    clip.start + clip.audio.fadeIn,
    end - clip.audio.fadeOut,
    fadeIn?.end,
    fadeOut?.start,
    // Al alargarse, los fundidos propios siguen empezando y acabando en los bordes del clip.
    clip.start,
    end,
  ].filter((time) => time !== undefined);

  return {
    clipId,
    assetId,
    start: from,
    duration: to - from,
    sourceIn: Math.max(0, clip.sourceIn - Math.round((clip.start - from) * speed)),
    speed,
    gain: sampleCurve(gainAt, from, to, corners).map(({ time, value }) => ({
      time: time - from,
      value,
    })),
  };
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));

const ramp = (elapsed: number, length: number) => (length === 0 ? 1 : clamp(elapsed / length));

/**
 * De 0 en `start` a 1 en `end`. Dos sonidos distintos suman potencias, no amplitudes: con rampas
 * rectas el volumen caería a mitad del cruce.
 */
const equalPower = (time: number, fade: Interval | undefined) =>
  fade ? Math.sin((clamp((time - fade.start) / (fade.end - fade.start)) * Math.PI) / 2) : 1;
