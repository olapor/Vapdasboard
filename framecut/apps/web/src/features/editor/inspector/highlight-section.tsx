import { textHighlightSchema } from '@framecut/core';
import type { TextClip, TextHighlight, Track } from '@framecut/core';
import { useMessages } from '@/i18n';
import { Choices } from '@/ui/choices';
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
      <Choices
        label={t.text.highlight.type}
        value={highlight?.type ?? 'none'}
        options={[
          { value: 'none', label: t.text.highlight.none },
          ...TYPES.map((type) => ({ value: type, label: t.text.highlight.types[type] })),
        ]}
        onChange={(type) =>
          set(type === 'none' ? null : { type, color: highlight?.color ?? INITIAL_COLOR })
        }
      />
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
