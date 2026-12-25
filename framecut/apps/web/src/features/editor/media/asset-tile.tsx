import { useEffect, useState } from 'react';
import { AudioLines, FileX } from 'lucide-react';
import type { Asset } from '@framecut/core';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';
import { useEditor, useSession } from '../session/session-context';
import { formatDuration } from './format';
import type { Thumbnail } from './thumbnails';

export function useThumbnail(assetId: string): Thumbnail | undefined {
  const { thumbnails } = useSession();
  const [thumbnail, setThumbnail] = useState<Thumbnail>();
  useEffect(() => {
    let current = true;
    thumbnails.load(assetId).then((loaded) => {
      if (current) setThumbnail(loaded);
    }, console.error);
    return () => {
      current = false;
    };
  }, [thumbnails, assetId]);
  return thumbnail;
}

export function AssetTile({ asset }: { asset: Asset }) {
  const session = useSession();
  const t = useMessages();
  const thumbnail = useThumbnail(asset.id);
  const selected = useEditor(
    ({ selection }) => selection?.kind === 'asset' && selection.id === asset.id,
  );
  return (
    <li>
      <button
        type="button"
        aria-pressed={selected}
        onClick={() => session.select(selected ? null : { kind: 'asset', id: asset.id })}
        className="group block w-full text-left"
      >
        <span
          className={cx(
            'relative grid aspect-video place-items-center overflow-hidden rounded-ctl bg-well outline-offset-1',
            selected ? 'outline-2 outline-edge' : 'group-hover:outline group-hover:outline-control',
          )}
        >
          {thumbnail?.status === 'missing' ? (
            <FileX className="size-6 text-danger" aria-hidden="true" />
          ) : thumbnail?.url ? (
            // Es un blob local: el optimizador de imágenes de Next no puede ni debe tratarlo.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbnail.url} alt="" className="size-full object-contain" />
          ) : (
            asset.kind === 'audio' && (
              <AudioLines className="size-7 text-track-audio" aria-hidden="true" />
            )
          )}
          {'duration' in asset && (
            <span className="absolute right-1 bottom-1 rounded-sm bg-well/85 px-1 text-xs tabular-nums">
              {formatDuration(asset.duration)}
            </span>
          )}
        </span>
        <span className="mt-1 block truncate text-xs">{asset.name}</span>
        {thumbnail?.status === 'missing' && (
          <span className="block text-xs text-danger">{t.media.missing}</span>
        )}
      </button>
    </li>
  );
}
