import { textHighlightSchema } from '@framecut/core';
import type { TextClip, TextHighlight, Track } from '@framecut/core';
import { useMessages } from '@/i18n';
import { ColorInput } from '@/ui/color-input';
import { Field } from '@/ui/field';
import { useSession } from '../session/session-context';
import { Section } from './section';

const TYPES = textHighlightSchema.shape.type.options;
const INITIAL_COLOR = '#ffd21f';

/** Resalta cada palabra cuando suena. */
export function HighlightSection({ clip, track }: { clip: TextClip; track: Track }) {
  const t = useMessages();
  const session = useSession();
  const { highlight } = clip;
  const set = (value: TextHighlight | null, mergeKey?: string) =>
    session.execute(
      { type: 'clips.setHighlight', payload: { clipId: clip.id, highlight: value } },
      mergeKey ? { mergeKey } : undefined,
    );
  return (
    <Section id="highlight" locked={track.locked} onReset={highlight ? () => set(null) : undefined}>
      <Field label={t.text.highlight.type}>
        {(id) => (
          <select
            id={id}
            className="field"
            value={highlight?.type ?? ''}
            onChange={(event) => {
              const type = TYPES.find((name) => name === event.target.value);
              set(type ? { type, color: highlight?.color ?? INITIAL_COLOR } : null);
            }}
          >
            <option value="">{t.text.highlight.none}</option>
            {TYPES.map((type) => (
              <option key={type} value={type}>
                {t.text.highlight.types[type]}
              </option>
            ))}
          </select>
        )}
      </Field>
      {highlight && (
        <Field label={t.text.highlight.color}>
          {(id) => (
            <ColorInput
              id={id}
              value={highlight.color}
              onInput={(color) => set({ ...highlight, color }, `${clip.id}-highlight`)}
              onCommit={session.closeGesture}
            />
          )}
        </Field>
      )}
    </Section>
  );
}
