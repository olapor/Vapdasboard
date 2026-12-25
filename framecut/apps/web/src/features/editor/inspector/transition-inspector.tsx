import { Trash2 } from 'lucide-react';
import {
  flicksToSeconds,
  frameDuration,
  maxTransition,
  minTransition,
  secondsToFlicks,
  transitionTypes,
} from '@framecut/core';
import type { Clip, Track, Transition } from '@framecut/core';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Field } from '@/ui/field';
import { useDocument, useSession } from '../session/session-context';
import { removeTransition } from '../timeline/actions';
import { ValueRow } from './value-row';

const SLIDER_SECONDS = 5;

interface TransitionInspectorProps {
  transition: Transition;
  track: Track;
  from: Clip;
  to: Clip;
}

export function TransitionInspector({ transition, track, from, to }: TransitionInspectorProps) {
  const t = useMessages();
  const session = useSession();
  const frameRate = useDocument((document) => document.settings.frameRate);
  const types = transitionTypes(track.kind);
  const limits = {
    min: flicksToSeconds(minTransition(frameRate)),
    max: flicksToSeconds(maxTransition(from, to)),
  };
  const { type, duration } = transition;
  const change = (changes: Partial<Pick<Transition, 'type' | 'duration'>>, mergeKey?: string) =>
    session.execute(
      { type: 'transitions.set', payload: { from: from.id, type, duration, ...changes } },
      mergeKey ? { mergeKey } : undefined,
    );
  const hint =
    track.kind === 'audio'
      ? t.transition.crossfadeHint
      : track.kind === 'video' && t.transition.hint;

  return (
    <>
      <h3 className="mb-3 text-base font-semibold">
        {track.kind === 'audio' ? t.transition.crossfade : t.transition.title}
      </h3>
      {track.locked && <p className="mb-3 text-muted">{t.clip.locked}</p>}
      <fieldset disabled={track.locked} className="flex min-w-0 flex-col gap-4 disabled:opacity-50">
        {types.length > 1 && (
          <Field label={t.transition.type}>
            {(id) => (
              <select
                id={id}
                className="field"
                value={type}
                onChange={(event) => {
                  const next = types.find((name) => name === event.target.value);
                  if (next) change({ type: next });
                }}
              >
                {types.map((name) => (
                  <option key={name} value={name}>
                    {t.transition.types[name]}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        <ValueRow
          label={t.transition.duration}
          value={flicksToSeconds(duration)}
          min={limits.min}
          max={Math.min(SLIDER_SECONDS, limits.max)}
          step={flicksToSeconds(frameDuration(frameRate))}
          limits={limits}
          onChange={(seconds) =>
            change({ duration: secondsToFlicks(seconds) }, `${from.id}-transition`)
          }
          onCommit={session.closeGesture}
        />
        {hint && <p className="text-muted">{hint}</p>}
        <Button
          variant="secondary"
          className="self-start"
          onClick={() => removeTransition(session, from.id)}
        >
          <Trash2 className="size-4" aria-hidden="true" /> {t.transition.remove}
        </Button>
      </fieldset>
    </>
  );
}
