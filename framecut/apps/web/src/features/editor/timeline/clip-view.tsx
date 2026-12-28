import type { MouseEvent, PointerEvent } from 'react';
import { clipEnd, formatTimecode, frameDuration, keyframeTimes } from '@framecut/core';
import type { Asset, Clip, FrameRate, MediaClip, Track, TrackKind } from '@framecut/core';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';
import { useLoaded } from '../media/use-loaded';
import { useEditor, useSession } from '../session/session-context';
import type { EditorSession } from '../session/editor-session';
import { selectedClipIds } from './actions';
import { startMove, startTrim } from './clip-gestures';
import { useClipTitle } from './clip-title';
import { Filmstrip } from './filmstrip';
import { timeToX } from './geometry';
import { toPixels } from './scale';
import { useTimelineView } from './timeline-view';
import { Waveform } from './waveform';

interface ClipViewProps {
  clip: Clip;
  track: Track;
  /** Ausente en los clips de texto. */
  asset: Asset | undefined;
  frameRate: FrameRate;
}

const CLIP_COLORS: Record<TrackKind, string> = {
  video: 'bg-clip-video',
  audio: 'bg-clip-audio',
  text: 'bg-text-clip text-on-text-clip',
};

const isMultiSelect = (event: MouseEvent) => event.shiftKey || event.ctrlKey || event.metaKey;

export function ClipView({ clip, track, asset, frameRate }: ClipViewProps) {
  const t = useMessages();
  const session = useSession();
  const { scrollerRef, headerWidth } = useTimelineView();
  const zoom = useEditor((state) => state.zoom);
  const selected = useEditor(
    ({ selection }) => selection?.kind === 'clips' && selection.ids.includes(clip.id),
  );
  const width = toPixels(clip.duration, zoom);
  const name = useClipTitle(clip, asset);
  const speed = clip.kind === 'media' ? clip.speed : 1;
  const pace =
    clip.kind === 'media' && clip.ramp ? t.clip.ramp.short : `${Math.round(speed * 100)} %`;
  const title = pace === '100 %' ? name : `${name} · ${pace}`;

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
        'group absolute inset-y-1 overflow-clip rounded-ctl',
        CLIP_COLORS[track.kind],
        selected && 'z-10',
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
          'absolute inset-0 flex flex-col text-left -outline-offset-4 select-none',
          selected && !track.locked && 'cursor-grab touch-none',
        )}
      >
        {asset && asset.kind !== 'audio' && track.kind !== 'audio' && (
          <>
            <ClipThumbnail assetId={asset.id} />
            {clip.kind === 'media' && asset.kind === 'video' && (
              <Filmstrip clip={clip} asset={asset} />
            )}
          </>
        )}
        {clip.kind === 'media' && asset && asset.kind !== 'image' && asset.audio && (
          <>
            <Waveform
              clip={clip}
              className={cx(
                'pointer-events-none absolute bottom-0.5',
                track.kind === 'audio' ? 'h-7 text-track-audio' : 'h-3.5 text-track-video/70',
              )}
            />
            <Fades clip={clip} className={track.kind === 'audio' ? 'h-full' : 'h-4.5'} />
          </>
        )}
        <span
          style={{ left: headerWidth + 4 }}
          className={cx(
            // Acompaña al desplazarse por un clip largo.
            'sticky block w-fit max-w-[calc(100%-0.5rem)] truncate rounded-[5px] px-1.5 text-xs font-medium',
            track.kind === 'text' ? 'my-auto text-sm font-semibold' : 'mt-1',
            track.kind === 'video' && 'bg-well/75',
            // Los tiradores de recorte no deben tapar el principio del nombre.
            selected && !track.locked ? 'mx-2.5 pointer-coarse:mx-6.5' : 'mx-1',
          )}
        >
          {title}
        </span>
        <KeyframeMarks clip={clip} frameRate={frameRate} />
      </button>
      {selected && (
        // Encima de los fotogramas, que si no taparían el borde.
        <span className="pointer-events-none absolute inset-0 rounded-ctl border-2 border-edge" />
      )}
      {!track.locked && width > 12 && (
        <>
          <TrimHandle edge="start" selected={selected} onTrim={onTrim} />
          <TrimHandle edge="end" selected={selected} onTrim={onTrim} />
        </>
      )}
    </div>
  );
}

function Fades({ clip, className }: { clip: MediaClip; className: string }) {
  const { fadeIn, fadeOut } = clip.audio;
  return (
    <>
      {fadeIn > 0 && <Fade side="in" duration={fadeIn} className={cx('left-0', className)} />}
      {fadeOut > 0 && (
        <Fade side="out" duration={fadeOut} className={cx('right-0 -scale-x-100', className)} />
      )}
    </>
  );
}

interface FadeProps {
  side: 'in' | 'out';
  duration: number;
  className: string;
}

/** La línea es el volumen; lo que deja encima, oscurecido, es lo que no se oye. */
function Fade({ side, duration, className }: FadeProps) {
  const zoom = useEditor((state) => state.zoom);
  return (
    <svg
      data-fade={side}
      aria-hidden="true"
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      className={cx('pointer-events-none absolute bottom-0', className)}
      style={{ width: toPixels(duration, zoom) }}
    >
      <path d="M0 0H1L0 1z" className="fill-well/70" />
      <path d="M0 1L1 0" className="stroke-ink" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function KeyframeMarks({ clip, frameRate }: { clip: Clip; frameRate: FrameRate }) {
  const zoom = useEditor((state) => state.zoom);
  return keyframeTimes(clip, frameDuration(frameRate)).map((time) => (
    <span
      key={time}
      data-keyframe
      className="pointer-events-none absolute top-6 size-2 -translate-x-1/2 rotate-45 border border-well bg-ink"
      style={{ left: toPixels(time - clip.start, zoom) }}
    />
  ));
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
    <span
      className="pointer-events-none absolute inset-0 bg-[auto_100%] bg-repeat-x"
      style={{ backgroundImage: `url("${thumbnail.url}")` }}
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
