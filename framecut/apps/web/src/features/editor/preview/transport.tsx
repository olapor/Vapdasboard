import {
  Pause,
  Play,
  SkipBack,
  SkipForward,
  StepBack,
  StepForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useStore } from 'zustand';
import { formatTimecode, projectDuration } from '@framecut/core';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';
import { IconButton } from '@/ui/icon-button';
import { isMac } from '../platform';
import { useDocument, useEditor, useSession } from '../session/session-context';
import { shortcutHint } from '../shortcuts';
import type { ShortcutId } from '../shortcuts';
import { seekToEnd, stepPlayhead } from '../timeline/actions';

export function TransportControls({ className }: { className?: string }) {
  const t = useMessages();
  const session = useSession();
  const { playback } = session;
  const playing = useEditor((state) => state.playing);
  const muted = useStore(playback.store, (state) => state.muted);
  const ready = useStore(playback.store, (state) => state.engine === 'ready');
  const held = useStore(playback.store, (state) => state.held);
  const duration = useDocument(projectDuration);
  const atStart = useEditor((state) => state.playhead === 0);
  const atEnd = useEditor((state) => state.playhead === duration);
  const hint = (id: ShortcutId) => shortcutHint(id, isMac(), t.shortcuts);

  return (
    <div role="group" aria-label={t.monitor.transport} className={cx('flex', className)}>
      <IconButton
        label={t.monitor.goStart}
        hint={hint('go-start')}
        aria-disabled={atStart}
        onClick={() => session.seek(0)}
      >
        <SkipBack className="size-4" aria-hidden="true" />
      </IconButton>
      <IconButton
        label={t.monitor.frameBack}
        hint={hint('frame-back')}
        aria-disabled={atStart}
        onClick={() => stepPlayhead(session, -1)}
      >
        <StepBack className="size-4" aria-hidden="true" />
      </IconButton>
      <IconButton
        label={playing ? t.monitor.pause : t.monitor.play}
        hint={held ? t.monitor.held : hint('play-pause')}
        aria-disabled={!playing && (duration === 0 || !ready || held)}
        onClick={playback.toggle}
      >
        {playing ? (
          <Pause className="size-5 fill-current" aria-hidden="true" />
        ) : (
          <Play className="size-5 fill-current" aria-hidden="true" />
        )}
      </IconButton>
      <IconButton
        label={t.monitor.frameForward}
        hint={hint('frame-forward')}
        onClick={() => stepPlayhead(session, 1)}
      >
        <StepForward className="size-4" aria-hidden="true" />
      </IconButton>
      <IconButton
        label={t.monitor.goEnd}
        hint={hint('go-end')}
        aria-disabled={atEnd}
        onClick={() => seekToEnd(session)}
      >
        <SkipForward className="size-4" aria-hidden="true" />
      </IconButton>
      <IconButton
        label={muted ? t.monitor.unmute : t.monitor.mute}
        className={cx('ml-2', muted && 'text-edge')}
        onClick={() => playback.setMuted(!muted)}
      >
        {muted ? (
          <VolumeX className="size-4" aria-hidden="true" />
        ) : (
          <Volume2 className="size-4" aria-hidden="true" />
        )}
      </IconButton>
    </div>
  );
}

/** Instante mostrado y duración total. Para escribir otro está el campo de la timeline. */
export function MonitorTimecode() {
  const t = useMessages();
  const playhead = useEditor((state) => state.playhead);
  const { frameRate } = useDocument((document) => document.settings);
  const duration = useDocument(projectDuration);
  return (
    <p className="truncate text-muted">
      <span data-timecode className="text-sm font-semibold text-ink">
        {formatTimecode(playhead, frameRate)}
      </span>{' '}
      <span aria-hidden="true">/</span> <span className="sr-only">{t.monitor.duration}</span>{' '}
      {formatTimecode(duration, frameRate)}
    </p>
  );
}
