import type { Clip, ProjectDocument, TextClip } from '@framecut/core';

export interface CaptionLine {
  id: string;
  /** En flicks, desde el principio. */
  start: number;
  text: string;
}

type Track = ProjectDocument['tracks'][number];

/** Los subtítulos son los únicos textos que saben cuándo suena cada palabra. */
const captionTrack = ({ tracks }: ProjectDocument): Track | undefined =>
  tracks.find(({ clips }) => clips.some((clip) => clip.kind === 'text' && clip.words));

export const captionLines = (document: ProjectDocument): CaptionLine[] =>
  (captionTrack(document)?.clips ?? []).flatMap((clip) =>
    clip.kind === 'text' ? [{ id: clip.id, start: clip.start, text: clip.text.content }] : [],
  );

const countWords = (text: string) => text.match(/\S+/g)?.length ?? 0;

/** Con otras palabras ya no se sabe cuándo suena cada una: se reparten según lo largas que son. */
function spread(text: string, duration: number): number[] {
  const words = text.match(/\S+/g) ?? [];
  const total = words.reduce((sum, word) => sum + word.length + 1, 0);
  let before = 0;
  return words.map((word) => {
    const start = Math.floor((before / total) * duration);
    before += word.length + 1;
    return start;
  });
}

function correct(clip: TextClip, text: string): TextClip {
  if (text === clip.text.content) return clip;
  const same = clip.words?.length === countWords(text);
  const words = same && clip.words ? clip.words : spread(text, clip.duration);
  return { ...clip, text: { ...clip.text, content: text }, words };
}

/** El mismo montaje con los subtítulos corregidos. El que se deja vacío desaparece. */
export function correctCaptions(
  document: ProjectDocument,
  texts: ReadonlyMap<string, string>,
): ProjectDocument {
  const target = captionTrack(document);
  return {
    ...document,
    tracks: document.tracks.map((track) =>
      track.id !== target?.id
        ? track
        : {
            ...track,
            clips: track.clips.flatMap<Clip>((clip) => {
              if (clip.kind !== 'text') return [clip];
              const text = (texts.get(clip.id) ?? clip.text.content).trim();
              return text === '' ? [] : [correct(clip, text)];
            }),
          },
    ),
  };
}
