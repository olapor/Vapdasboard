import { z } from 'zod';
import {
  contiguousPairs,
  fitTransition,
  transitionTypes,
  transitionTypeSchema,
} from '../project/transition';
import { define } from './define';
import { editableClip } from './editable-clip';

export const transitionCommands = {
  /** Crea o cambia la transición entre un clip y el que le sigue. La duración se ajusta a ambos. */
  'transitions.set': define({
    payload: z.strictObject({
      from: z.string(),
      type: transitionTypeSchema,
      duration: z.int().positive(),
    }),
    apply: (draft, { from, type, duration }) => {
      const track = editableClip(draft, from)?.track;
      const pair = track && contiguousPairs(track).find((candidate) => candidate.from.id === from);
      if (!pair || !transitionTypes(track.kind).includes(type)) return;
      const fitted = fitTransition(pair, duration, draft.settings.frameRate);
      if (fitted === undefined) return;
      const existing = track.transitions.find((transition) => transition.from === from);
      if (existing) Object.assign(existing, { type, duration: fitted });
      else track.transitions.push({ from, to: pair.to.id, type, duration: fitted });
    },
  }),
  'transitions.remove': define({
    payload: z.strictObject({ from: z.string() }),
    apply: (draft, { from }) => {
      const track = editableClip(draft, from)?.track;
      const index = track?.transitions.findIndex((transition) => transition.from === from) ?? -1;
      if (index !== -1) track?.transitions.splice(index, 1);
    },
  }),
};
