import type { Clip } from '@framecut/core';
import { useShallow } from 'zustand/react/shallow';
import { useLoaded } from '../media/use-loaded';
import { useEditor, useSession } from '../session/session-context';
import { lookTargets } from './targets';

/** Clips a los que se aplicará lo que se elija y la imagen con la que se dibujan las muestras. */
export function useLookTargets(accepts?: (clip: Clip) => boolean) {
  const session = useSession();
  const clips = useEditor(useShallow((state) => lookTargets(state, accepts)));
  const first = clips.find((clip) => clip.kind === 'media');
  const thumbnail = useLoaded(session.media.thumbnail, first?.assetId ?? '');
  const picture = first && thumbnail?.status === 'ok' ? (thumbnail.url ?? '') : '';
  return { clips, picture };
}
