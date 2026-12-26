import type { Clip } from '@framecut/core';
import { useMessages } from '@/i18n';
import { useDocument } from '../session/session-context';
import { useClipTitle } from '../timeline/clip-title';

/** Dice a qué se va a aplicar, para que nadie tenga que adivinarlo. */
export function TargetNote({ clips }: { clips: readonly Clip[] }) {
  const t = useMessages();
  const [first] = clips;
  if (!first) return t.library.noClip;
  return clips.length === 1 ? <OneClip clip={first} /> : t.library.appliesToMany(clips.length);
}

function OneClip({ clip }: { clip: Clip }) {
  const t = useMessages();
  const assets = useDocument((document) => document.assets);
  const title = useClipTitle(clip, clip.kind === 'media' ? assets[clip.assetId] : undefined);
  return t.library.appliesTo(title);
}
