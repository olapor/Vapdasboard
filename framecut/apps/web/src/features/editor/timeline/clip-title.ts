import type { Asset, Clip } from '@framecut/core';
import { useMessages } from '@/i18n';

/** Nombre del archivo o primera línea del texto. */
export function useClipTitle(clip: Clip, asset: Asset | undefined): string {
  const t = useMessages();
  if (clip.kind === 'media') return asset?.name ?? '';
  return clip.text.content.trim().split('\n')[0] || t.clip.emptyText;
}
