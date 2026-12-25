import type { TrackKind } from '@framecut/core';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';
import { useDocument } from '../session/session-context';
import { PanelFrame } from './panel-frame';
import type { PanelProps } from './panel-frame';

const TRACK_COLORS: Record<TrackKind, string> = {
  video: 'bg-track-video',
  audio: 'bg-track-audio',
  text: 'bg-track-text',
};

export function TimelinePanel(props: PanelProps) {
  const t = useMessages();
  const tracks = useDocument((document) => document.tracks);
  return (
    <PanelFrame id="timeline" title={t.timeline.title} {...props}>
      <div className="flex min-h-0 grow flex-col overflow-y-auto">
        <ul aria-label={t.timeline.tracks} className="flex shrink-0 flex-col gap-px">
          {/* El documento guarda las pistas de abajo arriba; se muestran de arriba abajo. */}
          {tracks.toReversed().map((track) => (
            <li key={track.id} className="flex h-14">
              <div className="relative flex w-28 shrink-0 flex-col justify-center bg-raised pr-2 pl-4 sm:w-36">
                <span
                  aria-hidden="true"
                  className={cx('absolute inset-y-0 left-0 w-1', TRACK_COLORS[track.kind])}
                />
                <span className="font-semibold">{track.name}</span>
                <span className="text-xs text-muted">{t.timeline.kinds[track.kind]}</span>
              </div>
              <div className="grow bg-well" />
            </li>
          ))}
        </ul>
        <p className="m-auto p-4 text-center text-balance text-muted">{t.timeline.empty}</p>
      </div>
    </PanelFrame>
  );
}
