import {
  captionLook,
  createEditState,
  createMediaClip,
  createProject,
  createTextClip,
  execute,
  findSilences,
  FLICKS_PER_SECOND,
  FRAME_RATES,
  frameDuration,
  invertRanges,
  normalizedVolume,
  PROPERTY_RANGES,
  secondsToFlicks,
  snapToFrame,
  subtitleClips,
  transcriptCues,
} from '@framecut/core';
import type {
  Asset,
  Clip,
  Command,
  FrameRate,
  Levels,
  MediaClip,
  ProjectDocument,
  SpokenWord,
  TimeRange,
} from '@framecut/core';
import { FORMATS } from '@/features/projects/formats';
import type { Seen } from './faces/camera';
import { planLayout } from './layout';
import type { Piece, Placement } from './layout';
import type { Recipe } from './recipe';

export type VideoAsset = Extract<Asset, { kind: 'video' }>;

/** Un trozo del original en su sitio del montaje. Tiempos en flicks. */
export interface Segment extends TimeRange {
  sourceIn: number;
}

/** Lo que se queda del original, ya ordenado, antes de repartirlo en partes. */
export interface Cut {
  asset: VideoAsset;
  rate: FrameRate;
  segments: Segment[];
  duration: number;
  volume: number;
}

/** Con más, exportar en un teléfono tarda el doble y en las redes no se nota. */
const MAX_FPS = 31;
const SILENCES = { threshold: 0.04, minimum: 0.6, padding: 0.2 };
const BLINK = 0.3 * FLICKS_PER_SECOND;

function rateFor(asset: VideoAsset): FrameRate {
  let wanted = asset.averageFrameRate;
  // A la mitad exacta se salta uno de cada dos: el movimiento sigue siendo regular.
  while (wanted > MAX_FPS) wanted /= 2;
  const distance = ({ num, den }: FrameRate) => Math.abs(num / den - wanted);
  return FRAME_RATES.reduce<FrameRate>(
    (best, rate) => (distance(rate) < distance(best) ? rate : best),
    FRAME_RATES[0],
  );
}

/**
 * Decide qué trozos quedan. `levels` falta si el vídeo no tiene sonido, y `removed` es lo que sobra por otros
 * motivos, en tiempos del original.
 */
export function cutVideo(
  asset: VideoAsset,
  levels: Levels | undefined,
  silences: boolean,
  removed: readonly TimeRange[] = [],
): Cut {
  const rate = rateFor(asset);
  const frame = frameDuration(rate);
  const length = Math.max(frame, Math.floor(asset.duration / frame) * frame);
  const timing = { start: 0, duration: length, sourceIn: 0, sourceOut: length, speed: 1 };
  const whole = createMediaClip({ id: 'todo', assetId: asset.id, ...timing });
  const quiet = silences && levels ? findSilences(whole, levels, SILENCES) : [];
  const dropped = [...quiet, ...removed].sort((a, b) => a.start - b.start);
  // Entre un silencio y una toma quitada queda a veces un respiro: se vería como un parpadeo.
  const isBlink = ({ start, end }: TimeRange) =>
    end - start < BLINK && removed.some((range) => range.start === end || range.end === start);
  const kept = invertRanges({ start: 0, end: length }, dropped)
    .filter((range) => !isBlink(range))
    .map(({ start, end }) => ({ start: snapToFrame(start, rate), end: snapToFrame(end, rate) }))
    .filter(({ start, end }) => end - start >= frame * 3);
  // Si no suena nada, el vídeo se deja como está: quitarlo todo no es lo que se pide.
  const ranges = kept.length > 0 ? kept : [{ start: 0, end: length }];
  let duration = 0;
  const segments = ranges.map(({ start, end }): Segment => {
    const segment = { sourceIn: start, start: duration, end: duration + end - start };
    duration = segment.end;
    return segment;
  });
  const volume = levels && normalizedVolume(whole, levels, PROPERTY_RANGES.volume.max);
  return { asset, rate, segments, duration, volume: volume ?? 1 };
}

/**
 * Lleva a su sitio en el montaje lo que se ha oído en el original. Se escucha sin cortar porque, con las
 * pausas naturales, el modelo entiende mejor.
 */
export function placeWords({ segments }: Cut, heard: readonly SpokenWord[]): SpokenWord[] {
  return heard.flatMap((word) => {
    const middle = secondsToFlicks((word.start + word.end) / 2);
    const segment = segments.find(
      ({ sourceIn, start, end }) => middle >= sourceIn && middle < sourceIn + end - start,
    );
    if (!segment) return [];
    const from = segment.start / FLICKS_PER_SECOND;
    const to = segment.end / FLICKS_PER_SECOND;
    const shift = (segment.start - segment.sourceIn) / FLICKS_PER_SECOND;
    const inside = (time: number) => Math.min(to, Math.max(from, time + shift));
    return [{ ...word, start: inside(word.start), end: inside(word.end) }];
  });
}

const SENTENCE_END = /[.!?…]["'»”)]*\s*$/u;

/**
 * Reparte el montaje en partes de `seconds` como mucho. Corta al final de una frase; si no la hay, en una
 * pausa o donde ya había un corte, y solo como último recurso a mitad de algo.
 */
export function planParts(
  { duration, segments, rate }: Cut,
  seconds: number | undefined,
  words: readonly SpokenWord[],
): TimeRange[] {
  if (!seconds) return [{ start: 0, end: duration }];
  const target = seconds * FLICKS_PER_SECOND;
  const sentences: number[] = [];
  const pauses: number[] = [];
  words.forEach((word, index) => {
    const next = words[index + 1];
    if (!next) return;
    const middle = secondsToFlicks((word.end + Math.max(word.end, next.start)) / 2);
    if (SENTENCE_END.test(word.text)) sentences.push(middle);
    else if (next.start - word.end >= 0.3) pauses.push(middle);
  });
  const cuts = segments.slice(1).map(({ start }) => start);
  const parts: TimeRange[] = [];
  let start = 0;
  while (duration - start > target) {
    const left = duration - start;
    // Lo que queda para dos partes se reparte: la última no debe ser un resto de tres segundos.
    const last = left < target * 1.6;
    const from = start + (last ? left * 0.35 : target * 0.6);
    const to = start + (last ? Math.min(target, left * 0.65) : target);
    const inside = (times: number[]) => times.filter((time) => time >= from && time <= to).at(-1);
    const end = snapToFrame(inside(sentences) ?? inside(pauses) ?? inside(cuts) ?? to, rate);
    parts.push({ start, end });
    start = end;
  }
  return [...parts, { start, end: duration }];
}

function frameSize(asset: VideoAsset, format: Recipe['format']) {
  if (format !== 'original') {
    const { width, height } = FORMATS.find(({ id }) => id === format) ?? FORMATS[0];
    return { width, height };
  }
  const scale = Math.min(1, 1080 / Math.min(asset.width, asset.height));
  const even = (value: number) => Math.max(16, Math.round((value * scale) / 2) * 2);
  return { width: even(asset.width), height: even(asset.height) };
}

export interface PartOptions {
  recipe: Recipe;
  range: TimeRange;
  words: readonly SpokenWord[];
  music: Asset | undefined;
  name: string;
  /** «Parte 2», si hay varias. */
  label: string | undefined;
  /** Las caras que se han visto en ese tramo, si la receta las necesita. */
  faces?: Seen | undefined;
}

/** Negro o blanco, lo que mejor se lea encima. */
export function readableOn(color: string): string {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => {
    const value = Number.parseInt(color.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.179 ? '#111111' : '#ffffff';
}

const TITLE_SECONDS = 4;
const OVER_VOICE = 0.16;
const PUNCH_IN = 1.12;

/** Acerca la imagen sin mover de su sitio a quien se mira. */
function punchIn({ transform, keyframes }: MediaClip): void {
  transform.scale *= PUNCH_IN;
  transform.x *= PUNCH_IN;
  transform.y *= PUNCH_IN;
  for (const list of [keyframes.x, keyframes.y]) {
    for (const keyframe of list ?? []) keyframe.value *= PUNCH_IN;
  }
}

/** Monta una parte con las mismas órdenes que usaría una persona: el resultado se abre en el editor. */
export function buildPart(cut: Cut, options: PartOptions): ProjectDocument {
  const { recipe, range, words, music, name, label } = options;
  const { asset, rate } = cut;
  const createId = () => crypto.randomUUID();
  const settings = { ...frameSize(asset, recipe.format), frameRate: { ...rate } };
  const project = createProject({ name, settings }, { createId, now: new Date() });
  const [audio, back] = project.tracks;
  if (!audio || !back) throw new Error('El proyecto nuevo no tiene pistas');
  let state = createEditState(project);
  const run = (command: Command) => {
    state = execute(state, command);
  };
  const add = (trackId: string, clips: readonly Clip[]) =>
    run({
      type: 'clips.add',
      payload: { items: clips.map((clip) => ({ trackId, clip })) },
    });
  const addTrack = (kind: 'video' | 'text') => {
    const id = createId();
    run({ type: 'tracks.add', payload: { id, kind } });
    return id;
  };

  run({ type: 'assets.add', payload: { assets: [asset, ...(music ? [music] : [])] } });
  const duration = range.end - range.start;
  const pieces = cut.segments.flatMap((segment, index) => {
    const start = Math.max(segment.start, range.start);
    const end = Math.min(segment.end, range.end);
    if (end <= start) return [];
    const sourceIn = segment.sourceIn + start - segment.start;
    return [{ index, start: start - range.start, duration: end - start, sourceIn }];
  });
  const placed = planLayout(pieces, {
    ...{ fit: recipe.fit, source: asset, frame: settings, rate, seen: options.faces },
  });
  const mediaClip = ({ start, duration: length, sourceIn }: Piece, place?: Placement) => {
    const clip = createMediaClip({
      ...{ id: createId(), assetId: asset.id, start, duration: length, speed: 1 },
      ...{ sourceIn, sourceOut: sourceIn + length },
    });
    if (!place) return clip;
    return {
      ...clip,
      framing: { ...clip.framing, ...place.framing },
      transform: { ...clip.transform, ...place.transform },
      keyframes: place.keyframes,
    };
  };

  const { width, height } = settings;
  // Con la misma proporción no sobra nada que rellenar.
  const fills = Math.abs(asset.width / asset.height - width / height) < 0.01;
  const blurred = recipe.fit === 'blur' && !fills;
  if (blurred) {
    const clips = pieces.map((piece) => {
      const clip = mediaClip(piece);
      clip.framing.fit = 'cover';
      clip.audio.volume = 0;
      clip.color.exposure = -0.35;
      clip.effects = [{ type: 'blur', amount: 0.7 }];
      return clip;
    });
    add(back.id, clips);
  }
  const front = blurred ? addTrack('video') : back.id;
  const clips = placed.map((piece) => {
    const clip = mediaClip(piece, piece.main);
    if (blurred) clip.framing.fit = 'contain';
    clip.audio.volume = cut.volume;
    if (recipe.punchIn && !blurred && !piece.second && piece.index % 2 === 1) punchIn(clip);
    return clip;
  });
  add(front, clips);
  const above = placed.flatMap((piece) => {
    if (!piece.second) return [];
    const clip = mediaClip(piece, piece.second);
    clip.audio.volume = 0;
    return [clip];
  });
  if (above.length > 0) add(addTrack('video'), above);
  clips.push(...above);
  if (recipe.filter !== 'none') {
    const { filter } = recipe;
    for (const { id } of clips) run({ type: 'clips.applyFilter', payload: { clipId: id, filter } });
  }

  if (music && music.kind !== 'image') {
    const frame = frameDuration(rate);
    const length = Math.floor(music.duration / frame) * frame;
    const volume = asset.audio ? OVER_VOICE : 0.8;
    const tracks: Clip[] = [];
    for (let start = 0; start < duration; start += length) {
      const played = Math.min(length, duration - start);
      const timing = { start, duration: played, sourceIn: 0, sourceOut: played, speed: 1 };
      const clip = createMediaClip({ id: createId(), assetId: music.id, ...timing });
      const ends = start + length >= duration;
      const fadeOut = ends ? Math.min(played, secondsToFlicks(1.5)) : 0;
      clip.audio = { ...clip.audio, volume, fadeOut };
      tracks.push(clip);
    }
    add(audio.id, tracks);
  }

  const portrait = height > width;
  /** Dónde se juntan las dos partes del cuadro en ese instante, si está repartido. */
  const seamAt = (time: number) => {
    const seam = placed.findLast(({ start }) => start <= time)?.seam;
    return seam === undefined ? undefined : seam - 0.5;
  };
  if (recipe.captions !== 'none') {
    const offset = range.start / FLICKS_PER_SECOND;
    const heard = words
      .filter(({ start }) => start >= offset && start < range.end / FLICKS_PER_SECOND)
      .map((word) => ({ ...word, start: word.start - offset, end: word.end - offset }));
    const cues = transcriptCues(
      heard,
      recipe.words === 'auto' ? (width > height ? 'phrases' : 'short') : recipe.words,
    )
      .filter(({ start }) => start < duration)
      .map((cue) => ({ ...cue, end: Math.min(cue.end, duration) }));
    const texts = subtitleClips(cues, rate, createId);
    if (texts.length > 0) {
      const trackId = addTrack('text');
      // En vertical, las redes tapan el borde de abajo con sus botones y la descripción.
      // Con el cuadro repartido van en la unión: ahí no tapan a nadie.
      for (const text of texts) {
        text.transform.y = seamAt(text.start + text.duration / 2) ?? (portrait ? 0.2 : 0.36);
      }
      add(trackId, texts);
      run({ type: 'captions.applyStyle', payload: { trackId, style: recipe.captions } });
      const { highlight } = captionLook(recipe.captions);
      if (recipe.color !== '' && highlight) {
        const own = { ...highlight, color: recipe.color };
        for (const { id } of texts) {
          run({ type: 'clips.setHighlight', payload: { clipId: id, highlight: own } });
        }
      }
    }
  }

  const headline = [recipe.title.trim(), label].filter(Boolean).join('\n');
  if (headline !== '') {
    const length = Math.min(duration, snapToFrame(secondsToFlicks(TITLE_SECONDS), rate));
    const position = { id: createId(), start: 0, duration: length };
    const clip = createTextClip({ ...position, preset: 'label', content: headline });
    Object.assign(clip.text, {
      ...{
        font: 'montserrat',
        size: portrait ? 0.034 : 0.06,
        color: readableOn(recipe.color || '#ffffff'),
        box: recipe.color || '#ffffff',
      },
      ...{ boxOpacity: 1, boxRadius: 0.3, lineHeight: 1.3 },
    });
    const seam = seamAt(0);
    // Entre dos personas ya están los subtítulos: arriba del todo. Con la cámara de juego, sobre el juego.
    const divided = seam === 0 ? -0.42 : seam === undefined ? undefined : seam + 0.12;
    clip.transform.y = divided ?? (portrait ? -0.27 : -0.34);
    add(addTrack('text'), [clip]);
  }
  const handle = recipe.handle.trim();
  if (handle !== '') {
    const position = { id: createId(), start: 0, duration };
    const clip = createTextClip({ ...position, preset: 'title', content: handle });
    Object.assign(clip.text, { font: 'montserrat', size: portrait ? 0.02 : 0.035 });
    clip.text.shadow = { color: '#000000', opacity: 0.8, blur: 0.3, distance: 0.04, angle: 90 };
    clip.transform.y = portrait ? -0.38 : -0.44;
    clip.transform.opacity = 0.75;
    add(addTrack('text'), [clip]);
  }
  return state.document;
}
