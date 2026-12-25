import { TextAlignCenter, TextAlignEnd, TextAlignStart } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  DEFAULT_TEXT,
  MAX_TEXT_LENGTH,
  MAX_TEXT_SIZE,
  MIN_TEXT_SIZE,
  textStyleSchema,
} from '@framecut/core';
import type { TextClip, TextStyle, Track } from '@framecut/core';
import { useMessages } from '@/i18n';
import { ColorInput } from '@/ui/color-input';
import { Field } from '@/ui/field';
import { IconButton } from '@/ui/icon-button';
import { useSession } from '../session/session-context';
import { differs } from './clip-sections';
import { Section } from './section';
import { ValueRow } from './value-row';

const ALIGN_ICONS: Record<TextStyle['align'], LucideIcon> = {
  left: TextAlignStart,
  center: TextAlignCenter,
  right: TextAlignEnd,
};
const FONTS = textStyleSchema.shape.font.options;
const DEFAULT_BOX = '#000000';

export function TextSection({ clip, track }: { clip: TextClip; track: Track }) {
  const t = useMessages();
  const session = useSession();
  const { text } = clip;

  /** Con `gesture`, los cambios seguidos se deshacen juntos hasta que se cierra. */
  const change = (changes: Partial<TextStyle>, gesture?: keyof TextStyle) =>
    session.execute(
      { type: 'clips.setText', payload: { clipId: clip.id, changes } },
      gesture && { mergeKey: `${clip.id}-${gesture}` },
    );
  const styled = differs(text, { ...DEFAULT_TEXT, content: text.content });

  return (
    <Section
      id="text"
      locked={track.locked}
      onReset={
        styled
          ? () =>
              session.execute({
                type: 'clips.reset',
                payload: { clipId: clip.id, section: 'text' },
              })
          : undefined
      }
    >
      <Field label={t.text.content}>
        {(id) => (
          <textarea
            id={id}
            rows={2}
            maxLength={MAX_TEXT_LENGTH}
            className="field h-auto resize-y py-1.5 pointer-coarse:h-auto"
            value={text.content}
            onChange={(event) => change({ content: event.target.value }, 'content')}
            onBlur={session.closeGesture}
          />
        )}
      </Field>
      <Field label={t.text.font}>
        {(id) => (
          <select
            id={id}
            className="field"
            value={text.font}
            onChange={(event) => {
              const font = FONTS.find((name) => name === event.target.value);
              if (font) change({ font });
            }}
          >
            {FONTS.map((name) => (
              <option key={name} value={name}>
                {t.text.fonts[name]}
              </option>
            ))}
          </select>
        )}
      </Field>
      <ValueRow
        label={t.text.size}
        value={text.size * 100}
        min={MIN_TEXT_SIZE * 100}
        max={MAX_TEXT_SIZE * 100}
        step={0.5}
        onChange={(size) => change({ size: size / 100 }, 'size')}
        onCommit={session.closeGesture}
      />
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Checkbox
          label={t.text.bold}
          checked={text.weight === 700}
          onChange={(bold) => change({ weight: bold ? 700 : 400 })}
        />
        <div role="group" aria-label={t.text.align} className="-mr-1.5 flex">
          {textStyleSchema.shape.align.options.map((align) => {
            const Icon = ALIGN_ICONS[align];
            return (
              <IconButton
                key={align}
                label={t.text.alignments[align]}
                aria-pressed={text.align === align}
                className="aria-pressed:text-edge"
                onClick={() => change({ align })}
              >
                <Icon className="size-4" aria-hidden="true" />
              </IconButton>
            );
          })}
        </div>
      </div>
      <Field label={t.text.color}>
        {(id) => (
          <ColorInput
            id={id}
            value={text.color}
            onInput={(color) => change({ color }, 'color')}
            onCommit={session.closeGesture}
          />
        )}
      </Field>
      <Checkbox
        label={t.text.box}
        checked={text.box !== null}
        onChange={(checked) => change({ box: checked ? DEFAULT_BOX : null })}
      />
      {text.box !== null && (
        <Field label={t.text.boxColor}>
          {(id) => (
            <ColorInput
              id={id}
              value={text.box ?? DEFAULT_BOX}
              onInput={(box) => change({ box }, 'box')}
              onCommit={session.closeGesture}
            />
          )}
        </Field>
      )}
    </Section>
  );
}

interface CheckboxProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function Checkbox({ label, checked, onChange }: CheckboxProps) {
  return (
    <label className="flex min-h-8 items-center gap-2 pointer-coarse:min-h-11">
      <input
        type="checkbox"
        className="size-4 accent-edge pointer-coarse:size-5"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}
