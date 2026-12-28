import { current } from 'immer';
import type { Draft } from 'immer';
import { z } from 'zod';
import type { TextHighlight } from '../frame/graph';
import { CAPTION_STYLES, captionLook } from '../project/caption-styles';
import { textHighlightSchema, textStyleSchema } from '../project/clip';
import type { TextClip } from '../project/clip';
import { deepCopy } from '../project/deep-copy';
import { sameWordPlaces } from '../subtitles/rewrite';
import { assignCopy } from './assign-copy';
import { define } from './define';
import { editableClip } from './editable-clip';

export const captionCommands = {
  /** Da a todos los textos de una pista el aspecto y la posición de uno. Cada uno conserva lo que dice. */
  'captions.matchStyle': define({
    payload: z.strictObject({ clipId: z.string() }),
    apply: (draft, { clipId }) => {
      const found = editableClip(draft, clipId);
      if (found?.clip.kind !== 'text') return;
      const { text, transform, highlight } = current(found.clip);
      const { x, y, scale, rotation } = transform;
      const style: Partial<typeof text> = { ...text };
      delete style.content;
      for (const clip of found.track.clips) {
        if (clip.kind !== 'text' || clip.id === clipId) continue;
        assignCopy(clip.text, style);
        Object.assign(clip.transform, { x, y, scale, rotation });
        setHighlight(clip, highlight ?? null);
      }
    },
  }),
  /** Da a todos los textos de una pista el aspecto de una plantilla. No los mueve de sitio. */
  'captions.applyStyle': define({
    payload: z.strictObject({ trackId: z.string(), style: z.enum(CAPTION_STYLES) }),
    apply: (draft, { trackId, style }) => {
      const track = draft.tracks.find(({ id }) => id === trackId);
      if (!track || track.locked) return;
      const { text, highlight, animation } = captionLook(style);
      for (const clip of track.clips) {
        if (clip.kind !== 'text') continue;
        assignCopy(clip.text, { ...text, content: clip.text.content });
        assignCopy(clip, { animation });
        setHighlight(clip, highlight);
      }
    },
  }),
  /**
   * Cambia lo que dicen varios textos sin moverlos. Conservan cuándo suena cada palabra solo si las nuevas
   * ocupan el sitio de las de antes.
   */
  'captions.rewrite': define({
    payload: z.strictObject({
      items: z.array(
        z.strictObject({ clipId: z.string(), content: textStyleSchema.shape.content }),
      ),
    }),
    apply: (draft, { items }) => {
      for (const { clipId, content } of items) {
        const clip = editableClip(draft, clipId)?.clip;
        if (clip?.kind !== 'text' || clip.text.content === content) continue;
        if (clip.words && !sameWordPlaces(clip.text.content, content, clip.words.length)) {
          delete clip.words;
        }
        clip.text.content = content;
      }
    },
  }),
  'clips.setHighlight': define({
    payload: z.strictObject({ clipId: z.string(), highlight: textHighlightSchema.nullable() }),
    apply: (draft, { clipId, highlight }) => {
      const clip = editableClip(draft, clipId)?.clip;
      if (clip?.kind === 'text') setHighlight(clip, highlight);
    },
  }),
};

/** Lo que ya es igual no se toca: así, repetirlo no gasta un paso de deshacer. */
export function setHighlight(clip: Draft<TextClip>, highlight: TextHighlight | null): void {
  if (!highlight) {
    if (clip.highlight) delete clip.highlight;
  } else if (clip.highlight?.type !== highlight.type || clip.highlight.color !== highlight.color) {
    clip.highlight = deepCopy(highlight);
  }
}
