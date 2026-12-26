import { AudioLines, Check, FileX, Plus } from 'lucide-react';
import type { Asset } from '@framecut/core';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';
import { IconButton } from '@/ui/icon-button';
import { useEditor, useSession } from '../session/session-context';
import { formatDuration } from './format';
import { appendAsset } from '../timeline/actions';
import { useLoaded } from './use-loaded';

export const ASSET_DRAG_TYPE = 'application/x-framecut-asset';

interface AssetTileProps {
  asset: Asset;
  /** Está en la timeline. */
  used: boolean;
}

export function AssetTile({ asset, used }: AssetTileProps) {
  const session = useSession();
  const t = useMessages();
  const thumbnail = useLoaded(session.media.thumbnail, asset.id);
  const selected = useEditor(
    ({ selection }) => selection?.kind === 'asset' && selection.id === asset.id,
  );
  return (
    <li className="relative">
      <button
        type="button"
        aria-pressed={selected}
        draggable
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = 'copy';
          event.dataTransfer.setData(ASSET_DRAG_TYPE, asset.id);
          session.setDraggedAsset(asset.id);
        }}
        onDragEnd={() => {
          session.setDraggedAsset(null);
          session.preview(null);
        }}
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
            <img src={thumbnail.url} alt="" className="absolute inset-0 size-full object-contain" />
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
      <IconButton
        label={t.media.append(asset.name)}
        onClick={() => appendAsset(session, asset)}
        className="absolute top-1 left-1 bg-well/85"
      >
        <Plus className="size-4" aria-hidden="true" />
      </IconButton>
      {used && (
        <span
          title={t.media.used}
          className="pointer-events-none absolute top-1 right-1 grid size-5 place-items-center rounded-full bg-edge text-on-edge"
        >
          <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
          <span className="sr-only">{t.media.used}</span>
        </span>
      )}
    </li>
  );
}
