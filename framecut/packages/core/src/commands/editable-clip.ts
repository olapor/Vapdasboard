import type { Draft } from 'immer';
import type { ProjectDocument } from '../project/schema';
import { clipContent, findClip } from '../timeline/track';

/** El clip, si existe y su pista no está bloqueada. `asset` solo falta en los de texto. */
export function editableClip(draft: Draft<ProjectDocument>, clipId: string) {
  const found = findClip(draft, clipId);
  if (!found || found.track.locked || !clipContent(draft, found.clip)) return undefined;
  const { clip } = found;
  return { ...found, asset: clip.kind === 'media' ? draft.assets[clip.assetId] : undefined };
}
