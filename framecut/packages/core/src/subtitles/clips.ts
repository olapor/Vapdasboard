import { clipEnd, createTextClip, MAX_TEXT_LENGTH } from '../project/clip';
import type { TextClip } from '../project/clip';
import type { Track } from '../project/schema';
import { FLICKS_PER_SECOND, frameDuration } from '../time';
import type { FrameRate } from '../time';
import { snapToFrame } from '../timeline/timing';
import type { Cue } from './parse';

/**
 * Convierte los subtítulos en clips de una misma pista, donde no se pueden solapar: los que empiezan a la
 * vez se juntan en uno, y el que se alarga sobre el siguiente se corta donde este empieza.
 */
export function subtitleClips(
  cues: readonly Cue[],
  rate: FrameRate,
  createId: () => string,
): TextClip[] {
  const frame = frameDuration(rate);
  const placed: Cue[] = [];
  for (const cue of cues) {
    const start = snapToFrame(cue.start, rate);
    const end = Math.max(start + frame, snapToFrame(cue.end, rate));
    const previous = placed.at(-1);
    if (previous && start <= previous.start) {
      previous.text += `\n${cue.text}`;
      previous.end = Math.max(previous.end, end);
      delete previous.words;
      continue;
    }
    if (previous && previous.end > start) previous.end = start;
    placed.push({ ...cue, start, end });
  }
  return placed.map(({ start, end, text, words }) => ({
    ...createTextClip({
      id: createId(),
      start,
      duration: end - start,
      preset: 'subtitle',
      content: text.slice(0, MAX_TEXT_LENGTH),
    }),
    ...(words && { words: words.map((time) => Math.max(0, time - start)) }),
  }));
}

const pad = (value: number, length = 2) => String(value).padStart(length, '0');

function formatSrtTime(flicks: number): string {
  const total = Math.round((flicks * 1000) / FLICKS_PER_SECOND);
  const seconds = Math.floor(total / 1000);
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return `${parts.map((part) => pad(part)).join(':')},${pad(total % 1000, 3)}`;
}

/** SRT con los textos de una pista. Los vacíos se omiten y no gastan número. */
export function formatSrt(track: Pick<Track, 'clips'>): string {
  return track.clips
    .flatMap((clip) => {
      // Una línea en blanco cerraría el subtítulo antes de tiempo.
      const text =
        clip.kind === 'text' ? clip.text.content.replaceAll(/\s*\n\s*/g, '\n').trim() : '';
      return text === '' ? [] : [{ from: clip.start, to: clipEnd(clip), text }];
    })
    .map(
      ({ from, to, text }, index) =>
        `${index + 1}\n${formatSrtTime(from)} --> ${formatSrtTime(to)}\n${text}\n`,
    )
    .join('\n');
}
