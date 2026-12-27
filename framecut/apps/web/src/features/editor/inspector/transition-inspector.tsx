import { Trash2 } from '@/ui/icons';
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
import { Choices } from '@/ui/choices';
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
      <h3 className="mb-4 font-wide text-lg">
        {track.kind === 'audio' ? t.transition.crossfade : t.transition.title}
      </h3>
      {track.locked && <p className="mb-3 text-muted">{t.clip.locked}</p>}
      <fieldset disabled={track.locked} className="flex min-w-0 flex-col gap-4 disabled:opacity-50">
        {types.length > 1 && (
          <Choices
            label={t.transition.type}
            value={type}
            options={types.map((name) => ({ value: name, label: t.transition.types[name] }))}
            onChange={(next) => change({ type: next })}
          />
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
