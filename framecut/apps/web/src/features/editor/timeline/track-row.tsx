import { Fragment, memo, useState } from 'react';
import type { ComponentType } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Ellipsis,
  EyeOff,
  FoldHorizontal,
  Lock,
  PencilLine,
  VolumeX,
} from '@/ui/icons';
import { clipEnd } from '@framecut/core';
import type { FrameRate, Track, TrackKind } from '@framecut/core';
import { RenameDialog } from '@/features/projects/rename-dialog';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';
import { IconButton } from '@/ui/icon-button';
import { Menu, MenuCheckItem, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/ui/menu';
import { useDocument, useEditor, useSession, useVisibleDocument } from '../session/session-context';
import { ClipView } from './clip-view';
import { CutView } from './cut-view';
import { timeToX, TRACK_HEIGHT } from './geometry';
import { useTimelineView } from './timeline-view';

const TRACK_COLORS: Record<TrackKind, string> = {
  video: 'bg-track-video',
  audio: 'bg-track-audio',
  text: 'bg-track-text',
};

interface TrackRowProps {
  track: Track;
  frameRate: FrameRate;
}

/** Memorizada: mover un clip solo repinta las pistas que cambian. */
export const TrackRow = memo(function TrackRow({ track, frameRate }: TrackRowProps) {
  const assets = useVisibleDocument((document) => document.assets);
  const { visible } = useTimelineView();
  const zoom = useEditor((state) => state.zoom);
  // Con cientos de clips, dibujar los que no se ven bloquea la página. El margen evita que aparezcan
  // de golpe al desplazarse o al recorrerlos con el tabulador.
  const margin = visible.to - visible.from;
  const isNear = (from: number, to: number) =>
    timeToX(to, zoom) >= visible.from - margin && timeToX(from, zoom) <= visible.to + margin;
  return (
    <li data-track-id={track.id} className="flex" style={{ height: TRACK_HEIGHT }}>
      <TrackHeader track={track} />
      <div
        className={cx(
          'relative grow bg-well',
          (track.hidden || track.muted) && 'opacity-50',
          track.locked && 'bg-locked',
        )}
      >
        {track.clips.map((clip, index) => {
          const asset = clip.kind === 'media' ? assets[clip.assetId] : undefined;
          if (clip.kind === 'media' && !asset) return null;
          if (!isNear(clip.start, clipEnd(clip))) return null;
          const next = track.clips[index + 1];
          return (
            // El corte va detrás de su clip también al recorrerlos con el tabulador.
            <Fragment key={clip.id}>
              <ClipView clip={clip} track={track} asset={asset} frameRate={frameRate} />
              {next?.start === clipEnd(clip) && (
                <CutView from={clip} to={next} track={track} frameRate={frameRate} />
              )}
            </Fragment>
          );
        })}
      </div>
    </li>
  );
});

function TrackHeader({ track }: { track: Track }) {
  const t = useMessages();
  const session = useSession();
  const { headerWidth } = useTimelineView();
  const [renaming, setRenaming] = useState(false);
  const last = useDocument((document) => document.tracks.at(-1)?.id === track.id);
  const first = useDocument((document) => document.tracks[0]?.id === track.id);
  const move = (offset: 1 | -1) =>
    session.execute({ type: 'tracks.move', payload: { trackId: track.id, offset } });
  const update = (changes: { muted?: boolean; hidden?: boolean; locked?: boolean }) =>
    session.execute({ type: 'tracks.update', payload: { trackId: track.id, changes } });
  const states: [boolean, ComponentType<{ className?: string }>, string][] = [
    [track.muted, VolumeX, t.timeline.muteOption],
    [track.hidden, EyeOff, t.timeline.hideOption],
    [track.locked, Lock, t.timeline.lockOption],
  ];
  return (
    <div
      className="sticky left-0 z-20 flex shrink-0 items-center bg-panel pr-0.5 pl-4 max-sm:pl-3.5"
      style={{ width: headerWidth }}
    >
      <span
        aria-hidden="true"
        className={cx('absolute inset-y-2.5 left-1.5 w-1 rounded-full', TRACK_COLORS[track.kind])}
      />
      <div className="min-w-0 grow">
        <span className="block truncate font-semibold" title={track.name}>
          {track.name}
        </span>
        <span className="flex h-4 items-center gap-1.5 text-xs text-muted">
          {states.some(([active]) => active)
            ? states.map(
                ([active, Icon, label]) =>
                  active && (
                    <span key={label} role="img" aria-label={label}>
                      <Icon className="size-3.5 text-edge" />
                    </span>
                  ),
              )
            : headerWidth > 100 && t.timeline.kinds[track.kind]}
        </span>
      </div>
      <Menu>
        <MenuTrigger asChild>
          <IconButton label={t.timeline.trackOptions(track.name)} className="max-sm:w-8">
            <Ellipsis className="size-4" aria-hidden="true" />
          </IconButton>
        </MenuTrigger>
        <MenuContent align="start">
          {track.kind !== 'text' && (
            <MenuCheckItem
              checked={track.muted}
              onCheckedChange={(checked) => update({ muted: checked === true })}
            >
              {t.timeline.muteOption}
            </MenuCheckItem>
          )}
          {track.kind !== 'audio' && (
            <MenuCheckItem
              checked={track.hidden}
              onCheckedChange={(checked) => update({ hidden: checked === true })}
            >
              {t.timeline.hideOption}
            </MenuCheckItem>
          )}
          <MenuCheckItem
            checked={track.locked}
            onCheckedChange={(checked) => update({ locked: checked === true })}
          >
            {t.timeline.lockOption}
          </MenuCheckItem>
          <MenuSeparator />
          <MenuItem onSelect={() => setRenaming(true)}>
            <PencilLine className="size-4" aria-hidden="true" /> {t.timeline.renameTrack}
          </MenuItem>
          <MenuItem disabled={last} onSelect={() => move(1)}>
            <ArrowUp className="size-4" aria-hidden="true" /> {t.timeline.trackUp}
          </MenuItem>
          <MenuItem disabled={first} onSelect={() => move(-1)}>
            <ArrowDown className="size-4" aria-hidden="true" /> {t.timeline.trackDown}
          </MenuItem>
          <MenuItem
            disabled={track.locked || track.clips.length === 0}
            onSelect={() =>
              session.execute({ type: 'clips.closeGaps', payload: { trackId: track.id } })
            }
          >
            <FoldHorizontal className="size-4" aria-hidden="true" /> {t.timeline.closeGaps}
          </MenuItem>
          <MenuSeparator />
          <MenuItem
            danger
            onSelect={() =>
              session.execute({ type: 'tracks.remove', payload: { trackId: track.id } })
            }
          >
            {t.timeline.removeTrack}
          </MenuItem>
        </MenuContent>
      </Menu>
      {renaming && (
        <RenameDialog
          title={t.timeline.renameTrack}
          currentName={track.name}
          onClose={() => setRenaming(false)}
          onRename={(name) => {
            setRenaming(false);
            session.execute({
              type: 'tracks.update',
              payload: { trackId: track.id, changes: { name } },
            });
          }}
        />
      )}
    </div>
  );
}
