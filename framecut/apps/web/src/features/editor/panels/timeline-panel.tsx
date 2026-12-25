import type { TrackKind } from '@framecut/core';
import { cx } from '@/ui/cx';
import { useDocument } from '../session/session-context';
import { PanelFrame } from './panel-frame';
import type { PanelProps } from './panel-frame';

const KINDS: Record<TrackKind, { label: string; color: string }> = {
  video: { label: 'Vídeo', color: 'bg-track-video' },
  audio: { label: 'Audio', color: 'bg-track-audio' },
  text: { label: 'Texto', color: 'bg-track-text' },
};

export function TimelinePanel(props: PanelProps) {
  const tracks = useDocument((document) => document.tracks);
  return (
    <PanelFrame id="timeline" title="Timeline" {...props}>
      <div className="flex min-h-0 grow flex-col overflow-y-auto">
        <ul aria-label="Pistas" className="flex shrink-0 flex-col gap-px">
          {/* El documento guarda las pistas de abajo arriba; se muestran de arriba abajo. */}
          {tracks.toReversed().map((track) => (
            <li key={track.id} className="flex h-14">
              <div className="relative flex w-28 shrink-0 flex-col justify-center bg-raised pr-2 pl-4 sm:w-36">
                <span
                  aria-hidden="true"
                  className={cx('absolute inset-y-0 left-0 w-1', KINDS[track.kind].color)}
                />
                <span className="font-semibold">{track.name}</span>
                <span className="text-xs text-muted">{KINDS[track.kind].label}</span>
              </div>
              <div className="grow bg-well" />
            </li>
          ))}
        </ul>
        <p className="m-auto p-4 text-center text-balance text-muted">
          Las pistas están vacías. Esta versión todavía no permite añadir clips.
        </p>
      </div>
    </PanelFrame>
  );
}
