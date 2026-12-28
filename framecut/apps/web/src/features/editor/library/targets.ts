import {
  clipContains,
  contiguousPairs,
  FLICKS_PER_SECOND,
  findClip,
  fitTransition,
} from '@framecut/core';
import type {
  Clip,
  Command,
  EffectType,
  FilterName,
  ProjectDocument,
  Track,
  TransitionType,
} from '@framecut/core';
import type { EditorSession, EditorState } from '../session/editor-session';
import { createId } from '../timeline/actions';

/** Intensidad con la que se pone un efecto. */
export const INITIAL_AMOUNT = 0.5;

const isMedia = (clip: Clip) => clip.kind === 'media';

/**
 * Los clips a los que se aplica un aspecto: los seleccionados o, sin selección, el que se ve en el
 * cabezal. Así basta con parar el vídeo y elegir.
 */
export function lookTargets(
  { edit, selection, playhead }: Pick<EditorState, 'edit' | 'selection' | 'playhead'>,
  accepts: (clip: Clip) => boolean = isMedia,
): Clip[] {
  const { document } = edit;
  if (selection?.kind === 'clips') {
    const chosen = selection.ids.flatMap((id) => {
      const found = findClip(document, id);
      const usable =
        found && !found.track.locked && found.track.kind !== 'audio' && accepts(found.clip);
      return usable ? [found.clip] : [];
    });
    if (chosen.length > 0) return chosen;
  }
  const visible = document.tracks
    .filter((track) => track.kind === 'video' && !track.locked && !track.hidden)
    .toReversed()
    .flatMap((track) => track.clips)
    .find((clip) => clipContains(clip, playhead) && accepts(clip));
  return visible ? [visible] : [];
}

/** Varias órdenes que se deshacen de una vez. */
export function runTogether(session: EditorSession, commands: readonly Command[]): void {
  const mergeKey = `juntas-${createId()}`;
  for (const command of commands) session.execute(command, { mergeKey });
  session.closeGesture();
}

export const applyFilter = (
  session: EditorSession,
  clipIds: readonly string[],
  filter: FilterName | null,
) =>
  runTogether(
    session,
    clipIds.map((clipId) => ({ type: 'clips.applyFilter', payload: { clipId, filter } })),
  );

/** Lo pone en todos o, si ya lo tienen todos, lo quita. */
export function toggleEffect(
  session: EditorSession,
  clips: readonly Clip[],
  type: EffectType,
): void {
  const has = (clip: Clip) => clip.effects.some((effect) => effect.type === type);
  const every = clips.every(has);
  runTogether(
    session,
    clips
      .filter((clip) => every || !has(clip))
      .map(({ id: clipId }) =>
        every
          ? { type: 'clips.removeEffect', payload: { clipId, type } }
          : {
              type: 'clips.setEffect',
              payload: { clipId, effect: { type, amount: INITIAL_AMOUNT } },
            },
      ),
  );
}

export interface Cut {
  track: Track;
  from: Clip;
  to: Clip;
}

/** Cortes en los que cabe una transición de imagen. */
export function imageCuts({ tracks, settings }: ProjectDocument): Cut[] {
  return tracks
    .filter((track) => track.kind === 'video' && !track.locked)
    .flatMap((track) => contiguousPairs(track).map((pair) => ({ track, ...pair })))
    .filter((cut) => fitTransition(cut, 1, settings.frameRate) !== undefined);
}

/** El corte de la transición o del clip seleccionados; si no, el más cercano al cabezal. */
export function targetCut({
  edit,
  selection,
  playhead,
}: Pick<EditorState, 'edit' | 'selection' | 'playhead'>): Cut | undefined {
  const cuts = imageCuts(edit.document);
  if (selection?.kind === 'transition') {
    return cuts.find(({ from }) => from.id === selection.from);
  }
  const distance = ({ to }: Cut) => Math.abs(to.start - playhead);
  const nearest = (list: Cut[]) =>
    list.reduce<Cut | undefined>(
      (best, cut) => (best && distance(best) <= distance(cut) ? best : cut),
      undefined,
    );
  const ids = selection?.kind === 'clips' ? selection.ids : [];
  const touching = cuts.filter(({ from, to }) => ids.includes(from.id) || ids.includes(to.id));
  return nearest(touching) ?? nearest(cuts);
}

export function setTransitions(
  session: EditorSession,
  cuts: readonly Cut[],
  type: TransitionType,
): void {
  runTogether(
    session,
    cuts.map(({ track, from }) => {
      const current = track.transitions.find((transition) => transition.from === from.id);
      const duration = current?.duration ?? FLICKS_PER_SECOND;
      return { type: 'transitions.set', payload: { from: from.id, type, duration } };
    }),
  );
}
