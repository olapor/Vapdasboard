import { Fragment, memo } from 'react';
import type { ComponentType } from 'react';
import { Ellipsis, EyeOff, Lock, VolumeX } from 'lucide-react';
import { clipEnd } from '@framecut/core';
import type { FrameRate, Track, TrackKind } from '@framecut/core';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';
import { IconButton } from '@/ui/icon-button';
import { Menu, MenuCheckItem, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/ui/menu';
import { useSession, useVisibleDocument } from '../session/session-context';
import { ClipView } from './clip-view';
import { CutView } from './cut-view';
import { TRACK_HEIGHT } from './geometry';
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
  const update = (changes: { muted?: boolean; hidden?: boolean; locked?: boolean }) =>
    session.execute({ type: 'tracks.update', payload: { trackId: track.id, changes } });
  const states: [boolean, ComponentType<{ className?: string }>, string][] = [
    [track.muted, VolumeX, t.timeline.muteOption],
    [track.hidden, EyeOff, t.timeline.hideOption],
    [track.locked, Lock, t.timeline.lockOption],
  ];
  return (
    <div
      className="sticky left-0 z-20 flex shrink-0 items-center border-r border-well bg-raised pr-1 pl-3"
      style={{ width: headerWidth }}
    >
      <span
        aria-hidden="true"
        className={cx('absolute inset-y-0 left-0 w-1', TRACK_COLORS[track.kind])}
      />
      <div className="min-w-0 grow">
        <span className="block font-semibold">{track.name}</span>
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
            : t.timeline.kinds[track.kind]}
        </span>
      </div>
      <Menu>
        <MenuTrigger asChild>
          <IconButton label={t.timeline.trackOptions(track.name)}>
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
    </div>
  );
}
