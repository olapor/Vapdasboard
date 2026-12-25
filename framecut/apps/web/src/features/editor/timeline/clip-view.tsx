import type { MouseEvent, PointerEvent } from 'react';
import { clipEnd, formatTimecode } from '@framecut/core';
import type { Asset, Clip, FrameRate, Track } from '@framecut/core';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';
import { useLoaded } from '../media/use-loaded';
import { useEditor, useSession } from '../session/session-context';
import type { EditorSession } from '../session/editor-session';
import { selectedClipIds } from './actions';
import { startMove, startTrim } from './clip-gestures';
import { timeToX } from './geometry';
import { toPixels } from './scale';
import { useTimelineView } from './timeline-view';
import { Waveform } from './waveform';

interface ClipViewProps {
  clip: Clip;
  track: Track;
  asset: Asset;
  frameRate: FrameRate;
}

const isMultiSelect = (event: MouseEvent) => event.shiftKey || event.ctrlKey || event.metaKey;

export function ClipView({ clip, track, asset, frameRate }: ClipViewProps) {
  const t = useMessages();
  const session = useSession();
  const { scrollerRef } = useTimelineView();
  const zoom = useEditor((state) => state.zoom);
  const selected = useEditor(
    ({ selection }) => selection?.kind === 'clips' && selection.ids.includes(clip.id),
  );
  const width = toPixels(clip.duration, zoom);
  const title = clip.speed === 1 ? asset.name : `${asset.name} · ${Math.round(clip.speed * 100)} %`;

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || isMultiSelect(event)) return;
    // Con el dedo, tocar un clip sin seleccionar puede ser el inicio de un desplazamiento.
    if (!selected && event.pointerType === 'touch') return;
    if (!selected) session.select({ kind: 'clips', ids: [clip.id] });
    if (scrollerRef.current) startMove(session, scrollerRef.current, event.nativeEvent);
  };

  const onTrim = (event: PointerEvent, edge: 'start' | 'end') => {
    if (event.button !== 0) return;
    event.stopPropagation();
    session.select({ kind: 'clips', ids: [clip.id] });
    if (scrollerRef.current) startTrim(session, scrollerRef.current, event.nativeEvent, clip, edge);
  };

  return (
    <div
      data-clip-id={clip.id}
      className={cx(
        'group absolute inset-y-1 overflow-hidden rounded-ctl',
        track.kind === 'audio' ? 'bg-clip-audio' : 'bg-clip-video',
        selected && 'z-10 outline-2 -outline-offset-2 outline-edge',
      )}
      style={{ left: timeToX(clip.start, zoom), width }}
    >
      <button
        type="button"
        aria-pressed={selected}
        aria-label={t.timeline.clip(
          title,
          track.name,
          formatTimecode(clip.start, frameRate),
          formatTimecode(clipEnd(clip), frameRate),
        )}
        onPointerDown={onPointerDown}
        onClick={(event) => session.select(selectionAfterClick(session, clip.id, event))}
        className={cx(
          'absolute inset-0 text-left -outline-offset-4 select-none',
          selected && !track.locked && 'cursor-grab touch-none',
        )}
      >
        {asset.kind !== 'audio' && <ClipThumbnail assetId={asset.id} />}
        {asset.kind !== 'image' && asset.audio && (
          <Waveform
            clip={clip}
            className={cx(
              'pointer-events-none absolute bottom-0.5',
              track.kind === 'audio' ? 'h-7 text-track-audio' : 'h-3.5 text-track-video/70',
            )}
          />
        )}
        <span
          className={cx(
            'absolute top-0.5 truncate rounded-sm px-1 text-xs',
            track.kind === 'audio' ? 'inset-x-1' : 'left-1 max-w-[calc(100%-0.5rem)] bg-well/75',
          )}
        >
          {title}
        </span>
      </button>
      {!track.locked && width > 12 && (
        <>
          <TrimHandle edge="start" selected={selected} onTrim={onTrim} />
          <TrimHandle edge="end" selected={selected} onTrim={onTrim} />
        </>
      )}
    </div>
  );
}

function selectionAfterClick(session: EditorSession, id: string, event: MouseEvent) {
  if (!isMultiSelect(event)) return { kind: 'clips' as const, ids: [id] };
  const current = selectedClipIds(session);
  const ids = current.includes(id) ? current.filter((other) => other !== id) : [...current, id];
  return ids.length > 0 ? { kind: 'clips' as const, ids } : null;
}

function ClipThumbnail({ assetId }: { assetId: string }) {
  const { media } = useSession();
  const thumbnail = useLoaded(media.thumbnail, assetId);
  if (thumbnail?.status !== 'ok' || !thumbnail.url) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={thumbnail.url}
      alt=""
      draggable={false}
      className="pointer-events-none absolute inset-y-0 left-0 h-full max-w-none object-contain"
    />
  );
}

interface TrimHandleProps {
  edge: 'start' | 'end';
  selected: boolean;
  onTrim: (event: PointerEvent, edge: 'start' | 'end') => void;
}

/** Solo para puntero. Con teclado se recorta escribiendo la duración en el inspector. */
function TrimHandle({ edge, selected, onTrim }: TrimHandleProps) {
  return (
    <span
      data-trim={edge}
      onPointerDown={(event) => onTrim(event, edge)}
      className={cx(
        'absolute inset-y-0 grid w-2 max-w-1/3 cursor-ew-resize touch-none place-items-center pointer-coarse:w-6',
        edge === 'start' ? 'left-0' : 'right-0',
        // Con el dedo solo aparecen al seleccionar: si no, estorbarían al desplazarse.
        selected ? 'bg-edge' : 'group-hover:bg-ink/40 pointer-coarse:hidden',
      )}
    >
      {selected && <span className="h-4 w-0.5 rounded-full bg-on-edge/70" />}
    </span>
  );
}
