import { current } from 'immer';
import { z } from 'zod';
import { define } from './define';
import { editableClip } from './editable-clip';

export const captionCommands = {
  /** Da a todos los textos de una pista el aspecto y la posición de uno. Cada uno conserva lo que dice. */
  'captions.matchStyle': define({
    payload: z.strictObject({ clipId: z.string() }),
    apply: (draft, { clipId }) => {
      const found = editableClip(draft, clipId);
      if (found?.clip.kind !== 'text') return;
      const { text, transform } = current(found.clip);
      const { x, y, scale, rotation } = transform;
      for (const clip of found.track.clips) {
        if (clip.kind !== 'text' || clip.id === clipId) continue;
        Object.assign(clip.text, { ...text, content: clip.text.content });
        Object.assign(clip.transform, { x, y, scale, rotation });
      }
    },
  }),
};
