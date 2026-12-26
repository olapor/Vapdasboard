import { useState } from 'react';
import { Mic, Pause, Play, Plus } from 'lucide-react';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { cx } from '@/ui/cx';
import { IconButton } from '@/ui/icon-button';
import { PanelBody } from '../library/panel-body';
import { useSession } from '../session/session-context';
import { MUSIC, SOUND_EFFECTS } from '../sounds/catalog';
import type { SoundId } from '../sounds/catalog';
import { addSound } from '../sounds/sound-actions';
import { useSoundPlayer } from '../sounds/use-sound-player';
import { PanelFrame } from './panel-frame';
import type { PanelProps } from './panel-frame';

export function AudioPanel(props: PanelProps) {
  const t = useMessages();
  const labels = t.library.sounds;
  const session = useSession();
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState<SoundId | null>(null);
  const { playing, toggle } = useSoundPlayer(() => setFailed(true));

  const add = async (id: SoundId, time?: number) => {
    setFailed(false);
    setAdding(id);
    try {
      await addSound(session, id, labels.names[id], time);
    } catch (error) {
      console.error(error);
      setFailed(true);
    }
    setAdding(null);
  };
  const row = (id: SoundId, detail?: string) => (
    <SoundRow
      key={id}
      name={labels.names[id]}
      detail={detail}
      playing={playing === id}
      busy={adding === id}
      onListen={() => {
        setFailed(false);
        toggle(id);
      }}
      onAdd={() => void add(id)}
      onDragStart={() => session.setLibraryDrop(({ time }) => void add(id, time))}
      onDragEnd={() => session.setLibraryDrop(null)}
    />
  );

  return (
    <PanelFrame id="audio" title={t.library.titles.audio} {...props}>
      <PanelBody hint={labels.hint}>
        <Button
          variant="secondary"
          className="self-start"
          onClick={() => {
            session.playback.pause();
            session.recorder.show();
          }}
        >
          <Mic className="size-4" aria-hidden="true" /> {labels.voice}
        </Button>
        {failed && (
          <p role="alert" className="text-danger">
            {labels.failed}
          </p>
        )}
        <h3 className="font-semibold">{labels.music}</h3>
        <ul aria-label={labels.music} className="flex flex-col gap-1.5">
          {MUSIC.map(({ id, seconds }) =>
            row(id, `${labels.moods[id]} · 0:${String(seconds).padStart(2, '0')}`),
          )}
        </ul>
        <h3 className="font-semibold">{labels.effects}</h3>
        <ul
          aria-label={labels.effects}
          className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-1.5"
        >
          {SOUND_EFFECTS.map((id) => row(id))}
        </ul>
        <p className="text-xs text-muted">{labels.note}</p>
      </PanelBody>
    </PanelFrame>
  );
}

interface SoundRowProps {
  name: string;
  detail?: string | undefined;
  playing: boolean;
  busy: boolean;
  onListen: () => void;
  onAdd: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}

function SoundRow({
  name,
  detail,
  playing,
  busy,
  onListen,
  onAdd,
  onDragStart,
  onDragEnd,
}: SoundRowProps) {
  const labels = useMessages().library.sounds;
  const Icon = playing ? Pause : Play;
  return (
    <li
      draggable
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'copy';
        event.dataTransfer.setData('application/x-framecut-library', name);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      className="flex min-w-0 items-center rounded-ctl bg-raised pr-1"
    >
      <button
        type="button"
        onClick={onListen}
        className="flex min-h-11 min-w-0 grow items-center gap-2.5 rounded-ctl px-2.5 text-left hover:bg-hover"
      >
        <span
          className={cx(
            'grid size-7 shrink-0 place-items-center rounded-full',
            playing ? 'bg-edge text-on-edge' : 'bg-clip-audio text-track-audio',
          )}
        >
          <Icon className="size-3.5 fill-current" aria-hidden="true" />
        </span>
        <span className="sr-only">{playing ? labels.stop : labels.listen}</span>
        <span className="min-w-0">
          <span className="block truncate font-medium">{name}</span>
          {detail && <span className="block truncate text-xs text-muted">{detail}</span>}
        </span>
      </button>
      <IconButton label={labels.add(name)} aria-disabled={busy} onClick={() => !busy && onAdd()}>
        <Plus className={cx('size-4', busy && 'animate-pulse')} aria-hidden="true" />
      </IconButton>
    </li>
  );
}
