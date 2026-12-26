import {
  FLICKS_PER_SECOND,
  flicksToSeconds,
  frameDuration,
  secondsToFlicks,
  textAnimationTypeSchema,
} from '@framecut/core';
import type { TextAnimation, TextAnimationType, TextClip, Track } from '@framecut/core';
import { useMessages } from '@/i18n';
import { Field } from '@/ui/field';
import { useDocument, useSession } from '../session/session-context';
import { Section } from './section';
import { ValueRow } from './value-row';

const TYPES = textAnimationTypeSchema.options;
const INITIAL_DURATION = FLICKS_PER_SECOND / 2;
/** Escribir de golpe no se aprecia. */
const TYPING_DURATION = 1.5 * FLICKS_PER_SECOND;
const SLIDER_SECONDS = 5;

export function AnimationSection({ clip, track }: { clip: TextClip; track: Track }) {
  const session = useSession();
  const { animation } = clip;
  return (
    <Section
      id="animation"
      locked={track.locked}
      onReset={
        animation.in || animation.out
          ? () =>
              session.execute({
                type: 'clips.reset',
                payload: { clipId: clip.id, section: 'animation' },
              })
          : undefined
      }
    >
      <EdgeRows clip={clip} edge="in" />
      <EdgeRows clip={clip} edge="out" />
    </Section>
  );
}

function EdgeRows({ clip, edge }: { clip: TextClip; edge: 'in' | 'out' }) {
  const t = useMessages();
  const session = useSession();
  const frame = useDocument((document) => frameDuration(document.settings.frameRate));
  const animation = clip.animation[edge];
  const set = (value: TextAnimation | null, mergeKey?: string) =>
    session.execute(
      { type: 'clips.setTextAnimation', payload: { clipId: clip.id, edge, animation: value } },
      mergeKey ? { mergeKey } : undefined,
    );
  const choose = (type: TextAnimationType | undefined) => {
    const initial = type === 'type' ? TYPING_DURATION : INITIAL_DURATION;
    set(type ? { type, duration: animation?.duration ?? initial } : null);
  };
  const nameOf = (type: TextAnimationType) => {
    if (edge === 'out' && type === 'fade') return t.text.animation.outFade;
    if (edge === 'out' && type === 'type') return t.text.animation.outType;
    return t.text.animation.types[type];
  };
  const longest = flicksToSeconds(clip.duration);
  const shortest = flicksToSeconds(frame);
  return (
    <>
      <Field label={t.text.animation[edge]}>
        {(id) => (
          <select
            id={id}
            className="field"
            value={animation?.type ?? ''}
            onChange={(event) => choose(TYPES.find((type) => type === event.target.value))}
          >
            <option value="">{t.text.animation.none}</option>
            {TYPES.map((type) => (
              <option key={type} value={type}>
                {nameOf(type)}
              </option>
            ))}
          </select>
        )}
      </Field>
      {animation && (
        <ValueRow
          label={t.text.animation[edge === 'in' ? 'inDuration' : 'outDuration']}
          value={flicksToSeconds(animation.duration)}
          min={shortest}
          max={Math.max(shortest, Math.min(SLIDER_SECONDS, longest))}
          step={shortest}
          limits={{ min: shortest, max: longest }}
          onChange={(seconds) =>
            set(
              { ...animation, duration: secondsToFlicks(seconds) },
              `${clip.id}-animation-${edge}`,
            )
          }
          onCommit={session.closeGesture}
        />
      )}
    </>
  );
}
