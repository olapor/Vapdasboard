import { useEffect, useState } from 'react';
import { AudioWaveform, Mic, ScissorsLineDashed, Volume2 } from 'lucide-react';
import { flicksToSeconds } from '@framecut/core';
import type { MediaClip, TimeRange } from '@framecut/core';
import { useLocale, useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Dialog } from '@/ui/dialog';
import { useSession } from '../session/session-context';
import { detachable } from '../timeline/clip-menu';
import {
  detachAudio,
  duckUnderOthers,
  normalizeVolume,
  removeSilences,
  silencesOf,
} from '../timeline/sound-actions';
import { ValueRow } from './value-row';

/** Herramientas que escuchan el clip y lo ajustan solas. Todo ocurre en el dispositivo. */
export function SoundTools({ clip }: { clip: MediaClip }) {
  const t = useMessages();
  const session = useSession();
  const [silencesOpen, setSilencesOpen] = useState(false);
  const [message, setMessage] = useState<string>();
  const video = detachable(session);
  return (
    <div className="flex flex-col gap-2 pt-1">
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => setSilencesOpen(true)}>
          <ScissorsLineDashed className="size-4" aria-hidden="true" /> {t.sound.silences}
        </Button>
        <Button variant="secondary" onClick={() => void normalizeVolume(session, clip.id)}>
          <Volume2 className="size-4" aria-hidden="true" /> {t.sound.normalize}
        </Button>
        <Button
          variant="secondary"
          title={t.sound.duckHint}
          onClick={() =>
            void duckUnderOthers(session, clip.id).then((changed) =>
              setMessage(changed ? undefined : t.sound.duckNothing),
            )
          }
        >
          <Mic className="size-4" aria-hidden="true" /> {t.sound.duck}
        </Button>
        {video && (
          <Button variant="secondary" onClick={() => detachAudio(session, video)}>
            <AudioWaveform className="size-4" aria-hidden="true" /> {t.sound.detach}
          </Button>
        )}
      </div>
      {message && (
        <p role="status" className="text-muted">
          {message}
        </p>
      )}
      <Dialog open={silencesOpen} onOpenChange={setSilencesOpen} title={t.sound.silencesTitle}>
        <SilenceForm clip={clip} onDone={() => setSilencesOpen(false)} />
      </Dialog>
    </div>
  );
}

function SilenceForm({ clip, onDone }: { clip: MediaClip; onDone: () => void }) {
  const t = useMessages();
  const locale = useLocale();
  const session = useSession();
  const [threshold, setThreshold] = useState(4);
  const [minimum, setMinimum] = useState(0.5);
  const [padding, setPadding] = useState(0.1);
  const [ranges, setRanges] = useState<TimeRange[]>();

  useEffect(() => {
    let current = true;
    silencesOf(session, clip, { threshold: threshold / 100, minimum, padding }).then(
      (found) => current && setRanges(found),
      console.error,
    );
    return () => {
      current = false;
    };
  }, [session, clip, threshold, minimum, padding]);

  const total = flicksToSeconds(
    (ranges ?? []).reduce((sum, { start, end }) => sum + end - start, 0),
  );
  const whole = ranges?.length === 1 && total >= flicksToSeconds(clip.duration);
  const seconds = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(total);
  return (
    <div className="flex flex-col gap-4 pt-2">
      <p className="text-muted">{t.sound.silencesHelp}</p>
      <ValueRow
        label={t.sound.threshold}
        value={threshold}
        min={0.5}
        max={30}
        step={0.5}
        onChange={setThreshold}
        onCommit={() => undefined}
      />
      <ValueRow
        label={t.sound.minimum}
        value={minimum}
        min={0.1}
        max={3}
        step={0.1}
        onChange={setMinimum}
        onCommit={() => undefined}
      />
      <ValueRow
        label={t.sound.padding}
        value={padding}
        min={0}
        max={0.5}
        step={0.05}
        onChange={setPadding}
        onCommit={() => undefined}
      />
      <p role="status" className="font-medium">
        {whole ? t.sound.allSilent : ranges ? t.sound.found(ranges.length, seconds) : ' '}
      </p>
      <Button
        disabled={!ranges?.length || whole}
        onClick={() => {
          if (!ranges) return;
          removeSilences(session, clip.id, ranges);
          onDone();
        }}
      >
        <ScissorsLineDashed className="size-4" aria-hidden="true" /> {t.sound.removeSilences}
      </Button>
    </div>
  );
}
