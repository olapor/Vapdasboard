import { clipEnd } from '../project/clip';
import type { Clip, MediaClip, SpeedPoint } from '../project/clip';
import { valueAt } from '../project/keyframes';
import type { ProjectDocument, Track } from '../project/schema';
import { transitionWindow } from '../project/transition';
import type { Transition } from '../project/transition';
import { FLICKS_PER_SECOND } from '../time';
import type { FrameRate } from '../time';
import { elapsedBetween, sourceTime } from '../timeline/speed-ramp';
import { sampleCurve } from './sample-curve';

/** Tramo de sonido colocado en la timeline. Tiempos en flicks. */
export interface AudioSegment {
  clipId: string;
  assetId: string;
  start: number;
  duration: number;
  sourceIn: number;
  speed: number;
  /** Si la hay, sustituye a `speed`. */
  ramp?: readonly SpeedPoint[];
  /** El tono no cambia con la velocidad. */
  keepPitch: boolean;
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

interface Fade {
  start: number;
  end: number;
  /** Los dos lados suenan idénticos: el corte cae en mitad de un material que sigue. */
  seamless: boolean;
}

interface Crossfades {
  in: Fade | undefined;
  out: Fade | undefined;
}

function crossfades(track: Track, clip: MediaClip, rate: FrameRate): Crossfades {
  const fade = (transition: Transition | undefined): Fade | undefined => {
    const from = track.clips.find(({ id }) => id === transition?.from);
    const to = track.clips.find(({ id }) => id === transition?.to);
    if (!transition || !from || !to) return undefined;
    return {
      ...transitionWindow(to.start, transition.duration, rate),
      seamless: isSeamless(from, to),
    };
  };
  return {
    in: fade(track.transitions.find(({ to }) => to === clip.id)),
    out: fade(track.transitions.find(({ from }) => from === clip.id)),
  };
}

/** Clips que salen de dividir uno: el segundo sigue justo donde lo deja el primero. */
const isSeamless = (from: Clip, to: Clip) =>
  from.kind === 'media' &&
  to.kind === 'media' &&
  from.assetId === to.assetId &&
  from.speed === to.speed &&
  JSON.stringify(from.ramp) === JSON.stringify(to.ramp) &&
  from.audio.keepPitch === to.audio.keepPitch &&
  Math.abs(sourceTime(from, to.start) - to.sourceIn) <= ONE_SAMPLE;

const ONE_SAMPLE = FLICKS_PER_SECOND / 48_000;

/**
 * En una transición el sonido se alarga más allá del clip, mientras al original le quede. Si no le
 * queda, el fundido termina donde se acaba: así nunca se corta de golpe.
 */
function clipSegment(clip: MediaClip, sourceDuration: number, fades: Crossfades): AudioSegment {
  const { id: clipId, assetId, speed, ramp } = clip;
  const end = clipEnd(clip);
  const before = Math.floor(elapsedBetween(clip, 0, clip.sourceIn));
  const left = Math.floor(elapsedBetween(clip, clip.sourceIn, sourceDuration));
  const after = Math.max(0, left - clip.duration);
  const from = fades.in ? Math.max(fades.in.start, clip.start - before) : clip.start;
  const to = fades.out ? Math.min(fades.out.end, end + after) : end;
  const fadeIn = fades.in && { ...fades.in, start: from };
  const fadeOut = fades.out && { ...fades.out, end: to };

  const gainAt = (time: number) =>
    valueAt(clip, 'volume', time) *
    slope(time - clip.start, clip.audio.fadeIn) *
    slope(end - time, clip.audio.fadeOut) *
    crossfade(time, fadeIn) *
    crossfade(time, fadeOut && { ...fadeOut, start: fadeOut.end, end: fadeOut.start });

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
    sourceIn: Math.max(0, sourceTime(clip, from)),
    speed,
    ...(ramp && { ramp }),
    keepPitch: clip.audio.keepPitch !== false,
    gain: sampleCurve(gainAt, from, to, corners).map(({ time, value }) => ({
      time: time - from,
      value,
    })),
  };
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));

const slope = (elapsed: number, length: number) => (length === 0 ? 1 : clamp(elapsed / length));

/**
 * De 0 en `start` a 1 en `end`. Dos sonidos distintos suman potencias, no amplitudes: con rampas
 * rectas el volumen caería a mitad del cruce. Dos idénticos sí suman amplitudes, y son las rectas
 * las que lo mantienen: con la otra curva subiría 3 dB.
 */
function crossfade(time: number, fade: Fade | undefined): number {
  if (!fade) return 1;
  const progress = clamp((time - fade.start) / (fade.end - fade.start));
  return fade.seamless ? progress : Math.sin((progress * Math.PI) / 2);
}
