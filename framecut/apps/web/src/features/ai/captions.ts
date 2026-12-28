import { clipEnd, FLICKS_PER_SECOND, flicksToSeconds, textWords } from '@framecut/core';
import type { Command, ProjectDocument, TextClip, Track } from '@framecut/core';
import { AI_LIMITS } from '@framecut/cloud/ai-contract';

/** Un subtítulo tal como estaba al pedir algo sobre él. */
export interface Caption {
  id: string;
  text: string;
  start: number;
  end: number;
}

/** Los subtítulos escritos de una pista, en orden. Los vacíos no se envían. */
export const captionsOf = (track: Track): Caption[] =>
  track.clips.flatMap((clip) =>
    clip.kind === 'text' && clip.text.content.trim() !== ''
      ? [{ id: clip.id, text: clip.text.content.trim(), start: clip.start, end: clipEnd(clip) }]
      : [],
  );

/** Reparte los subtítulos en peticiones que el servidor admite. Cada una gasta un uso. */
export function batches(captions: readonly Caption[]): Caption[][] {
  const groups: Caption[][] = [];
  let characters = 0;
  for (const caption of captions) {
    const group = groups.at(-1);
    characters += caption.text.length;
    if (group && group.length < AI_LIMITS.lines && characters <= AI_LIMITS.lineCharacters) {
      group.push(caption);
    } else {
      groups.push([caption]);
      characters = caption.text.length;
    }
  }
  return groups;
}

/** Varios subtítulos seguidos que forman una frase o casi. */
export interface Segment {
  start: number;
  end: number;
  text: string;
}

const SENTENCE_END = /[.!?…。！？]["'»”)]*$/u;
const PAUSE = FLICKS_PER_SECOND;
/** Más cortos solo añadirían números que leer; más largos, menos sitios donde cortar. */
const SEGMENT = { shortest: 20, longest: 200 };

/**
 * Junta los subtítulos en frases, hasta donde admite el servidor. `complete` es falso si el vídeo dice más
 * de lo que cabe.
 */
export function segmentsOf(captions: readonly Caption[]): {
  segments: Segment[];
  complete: boolean;
} {
  const segments: Segment[] = [];
  let characters = 0;
  for (const { start, end, text: written } of captions) {
    const text = textWords(written).join(' ');
    const last = segments.at(-1);
    const joined =
      last &&
      start - last.end < PAUSE &&
      last.text.length + text.length < SEGMENT.longest &&
      !(last.text.length >= SEGMENT.shortest && SENTENCE_END.test(last.text));
    const added = text.length + 1; // El espacio o el salto de línea que lo separa.
    const full =
      characters + added > AI_LIMITS.transcriptCharacters ||
      (!joined && segments.length === AI_LIMITS.segments);
    if (full) return { segments, complete: false };
    characters += added;
    if (joined) Object.assign(last, { end, text: `${last.text} ${text}` });
    else segments.push({ start, end, text });
  }
  return { segments, complete: true };
}

/** Texto seguido, para escribir a partir de él. */
export const transcriptOf = (segments: readonly Segment[]) =>
  segments.map(({ text }) => text).join('\n');

export const toSeconds = ({ start, end, text }: Segment) => ({
  start: flicksToSeconds(start),
  end: flicksToSeconds(end),
  text,
});

const textClips = ({ tracks }: Pick<ProjectDocument, 'tracks'>) =>
  new Map(
    tracks.flatMap(({ clips }) =>
      clips.flatMap((clip): [string, TextClip][] =>
        clip.kind === 'text' ? [[clip.id, clip]] : [],
      ),
    ),
  );

export interface Rewrite {
  caption: Caption;
  text: string;
}

/** Las correcciones que cambian algo. */
export const changesIn = (captions: readonly Caption[], lines: readonly string[]): Rewrite[] =>
  captions.flatMap((caption, index) => {
    const text = lines[index];
    return text !== undefined && text !== caption.text ? [{ caption, text }] : [];
  });

/** Lo que se haya vuelto a escribir desde que se pidió se respeta. */
export function rewriteCommand(
  document: Pick<ProjectDocument, 'tracks'>,
  rewrites: readonly Rewrite[],
): Command {
  const clips = textClips(document);
  return {
    type: 'captions.rewrite',
    payload: {
      items: rewrites.flatMap(({ caption, text }) =>
        clips.get(caption.id)?.text.content.trim() === caption.text
          ? [{ clipId: caption.id, content: text }]
          : [],
      ),
    },
  };
}

/** Pista nueva con la traducción: los mismos tiempos y el mismo aspecto que cada original. */
export function translationCommands(
  document: Pick<ProjectDocument, 'tracks'>,
  rewrites: readonly Rewrite[],
  {
    trackId,
    createId,
    hide,
  }: { trackId: string; createId: () => string; hide: string | undefined },
): Command[] {
  const clips = textClips(document);
  const items = rewrites.flatMap(({ caption, text }) => {
    const original = clips.get(caption.id);
    if (!original) return [];
    const clip: TextClip = {
      ...original,
      id: createId(),
      text: { ...original.text, content: text },
    };
    delete clip.words; // Son los tiempos de las palabras del original.
    return [{ trackId, clip }];
  });
  if (items.length === 0) return [];
  return [
    ...(hide === undefined
      ? []
      : [
          { type: 'tracks.update' as const, payload: { trackId: hide, changes: { hidden: true } } },
        ]),
    { type: 'tracks.add', payload: { id: trackId, kind: 'text' } },
    { type: 'clips.add', payload: { items } },
  ];
}
