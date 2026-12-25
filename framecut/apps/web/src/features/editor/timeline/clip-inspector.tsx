import { Trash2 } from 'lucide-react';
import { formatTimecode, MAX_SPEED, MIN_SPEED, parseTimecode } from '@framecut/core';
import type { Asset, Clip, Track } from '@framecut/core';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { CommitInput } from '@/ui/commit-input';
import { Field } from '@/ui/field';
import { useDocument, useSession } from '../session/session-context';
import { removeSelected } from './actions';

interface ClipInspectorProps {
  clip: Clip;
  track: Track;
  asset: Asset;
}

export function ClipInspector({ clip, track, asset }: ClipInspectorProps) {
  const t = useMessages();
  const session = useSession();
  const frameRate = useDocument((document) => document.settings.frameRate);

  const commitTime = (apply: (time: number) => void) => (text: string) => {
    const time = parseTimecode(text, frameRate);
    if (time === undefined) return t.timeline.timecodeError;
    apply(time);
    return undefined;
  };

  return (
    <>
      <h3 className="mb-3 text-base font-semibold wrap-anywhere">{asset.name}</h3>
      <fieldset disabled={track.locked} className="flex flex-col gap-4 disabled:opacity-50">
        <div className="grid grid-cols-2 items-start gap-3">
          <Field label={t.clip.start}>
            {(id) => (
              <CommitInput
                id={id}
                className="field tabular-nums"
                autoComplete="off"
                value={formatTimecode(clip.start, frameRate)}
                onCommit={commitTime((start) =>
                  session.execute({
                    type: 'clips.move',
                    payload: { moves: [{ clipId: clip.id, trackId: track.id, start }] },
                  }),
                )}
              />
            )}
          </Field>
          <Field label={t.clip.duration}>
            {(id) => (
              <CommitInput
                id={id}
                className="field tabular-nums"
                autoComplete="off"
                value={formatTimecode(clip.duration, frameRate)}
                onCommit={commitTime((duration) =>
                  session.execute({
                    type: 'clips.trim',
                    payload: { clipId: clip.id, edge: 'end', time: clip.start + duration },
                  }),
                )}
              />
            )}
          </Field>
        </div>
        {asset.kind !== 'image' && (
          <Field label={t.clip.speed}>
            {(id) => (
              <CommitInput
                id={id}
                className="field tabular-nums"
                inputMode="decimal"
                autoComplete="off"
                value={String(Math.round(clip.speed * 1000) / 10)}
                onCommit={(text) => {
                  const speed = Number(text.trim().replace(',', '.')) / 100;
                  if (!(speed >= MIN_SPEED && speed <= MAX_SPEED)) {
                    return t.clip.speedError(MIN_SPEED * 100, MAX_SPEED * 100);
                  }
                  session.execute({
                    type: 'clips.setSpeed',
                    payload: { clipId: clip.id, speed },
                  });
                  return undefined;
                }}
              />
            )}
          </Field>
        )}
        <RemoveButton />
      </fieldset>
    </>
  );
}

export function MultiClipInspector({ count }: { count: number }) {
  const t = useMessages();
  return (
    <>
      <h3 className="mb-3 text-base font-semibold">{t.clip.many(count)}</h3>
      <RemoveButton />
    </>
  );
}

function RemoveButton() {
  const t = useMessages();
  const session = useSession();
  return (
    <Button
      variant="secondary"
      className="self-start"
      onClick={() => removeSelected(session, false)}
    >
      <Trash2 className="size-4" aria-hidden="true" /> {t.timeline.remove}
    </Button>
  );
}
