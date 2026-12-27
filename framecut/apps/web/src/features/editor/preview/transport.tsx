import {
  Pause,
  Play,
  SkipBack,
  SkipForward,
  StepBack,
  StepForward,
  Volume2,
  VolumeX,
} from '@/ui/icons';
import { useStore } from 'zustand';
import { formatTimecode, parseTimecode, projectDuration } from '@framecut/core';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';
import { CommitInput } from '@/ui/commit-input';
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
    <div
      role="group"
      aria-label={t.monitor.transport}
      className={cx('flex items-center', className)}
    >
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
        className="mx-1.5 size-10 rounded-full bg-ink text-well hover:bg-white aria-disabled:hover:bg-ink pointer-coarse:size-12"
        aria-disabled={!playing && (duration === 0 || !ready || held)}
        onClick={playback.toggle}
      >
        {playing ? (
          <Pause className="size-5" weight="fill" aria-hidden="true" />
        ) : (
          <Play className="size-5" weight="fill" aria-hidden="true" />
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

/** El instante del cabezal y lo que dura todo. Escribir otro código de tiempo lleva allí. */
export function MonitorTimecode() {
  const t = useMessages();
  const session = useSession();
  const playhead = useEditor((state) => state.playhead);
  const { frameRate } = useDocument((document) => document.settings);
  const duration = useDocument(projectDuration);
  return (
    <div className="relative flex min-w-0 items-center text-muted">
      <CommitInput
        data-timecode
        aria-label={t.timeline.position}
        value={formatTimecode(playhead, frameRate)}
        autoComplete="off"
        className="-ml-1.5 h-8 w-26 shrink-0 rounded-ctl bg-transparent px-1.5 text-sm font-semibold text-ink hover:bg-raised focus:bg-raised aria-invalid:text-danger pointer-coarse:h-11 pointer-coarse:w-28 pointer-coarse:text-base"
        errorClassName="absolute bottom-full left-0 z-30 w-56 rounded-ctl bg-raised p-2"
        onCommit={(text) => {
          const time = parseTimecode(text, frameRate);
          if (time === undefined) return t.timeline.timecodeError;
          session.seek(time);
          return undefined;
        }}
      />
      <p className="truncate">
        <span aria-hidden="true">/ </span>
        <span className="sr-only">{t.monitor.duration} </span>
        {formatTimecode(duration, frameRate)}
      </p>
    </div>
  );
}
