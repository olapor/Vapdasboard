import { Bold, CaseUpper, Italic, TextAlignCenter, TextAlignEnd, TextAlignStart } from '@/ui/icons';
import type { Icon } from '@/ui/icons';
import {
  DEFAULT_TEXT,
  MAX_TEXT_LENGTH,
  MAX_TEXT_SIZE,
  MIN_TEXT_SIZE,
  textStyleSchema,
} from '@framecut/core';
import type { TextClip, TextShadow, TextStyle, Track } from '@framecut/core';
import { FONT_FAMILIES } from '@framecut/engine';
import { useMessages } from '@/i18n';
import { Checkbox } from '@/ui/checkbox';
import { Choices } from '@/ui/choices';
import { ColorInput } from '@/ui/color-input';
import { Field } from '@/ui/field';
import { IconButton } from '@/ui/icon-button';
import { useSession } from '../session/session-context';
import { differs } from './differs';
import { Section } from './section';
import { ValueRow } from './value-row';

const ALIGN_ICONS: Record<TextStyle['align'], Icon> = {
  left: TextAlignStart,
  center: TextAlignCenter,
  right: TextAlignEnd,
};
const FONTS = textStyleSchema.shape.font.options;
const TOGGLE = 'w-10 bg-raised aria-pressed:bg-ink aria-pressed:text-well';
const DEFAULT_BOX = '#000000';
const DEFAULT_OUTLINE = { color: '#000000', width: 0.06 };
const DEFAULT_SHADOW = { color: '#000000', opacity: 0.7, blur: 0.2, distance: 0.08, angle: 45 };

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
  // El contorno y la sombra se comparan con `null`, así que basta con mirar cada campo.
  const styled = differs(text, { ...DEFAULT_TEXT, content: text.content });
  const { outline, shadow } = text;

  return (
    <>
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
        <Choices
          label={t.text.font}
          value={text.font}
          options={FONTS.map((name) => ({
            value: name,
            label: t.text.fonts[name],
            style: { fontFamily: FONT_FAMILIES[name] },
          }))}
          onChange={(font) => change({ font })}
        />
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
          <div className="flex gap-1.5">
            <IconButton
              label={t.text.bold}
              aria-pressed={text.weight === 700}
              className={TOGGLE}
              onClick={() => change({ weight: text.weight === 700 ? 400 : 700 })}
            >
              <Bold className="size-4" aria-hidden="true" />
            </IconButton>
            <IconButton
              label={t.text.italic}
              aria-pressed={text.italic}
              className={TOGGLE}
              onClick={() => change({ italic: !text.italic })}
            >
              <Italic className="size-4" aria-hidden="true" />
            </IconButton>
            <IconButton
              label={t.text.caps}
              aria-pressed={text.caps === true}
              className={TOGGLE}
              onClick={() => change({ caps: !text.caps })}
            >
              <CaseUpper className="size-4" aria-hidden="true" />
            </IconButton>
          </div>
          <div role="group" aria-label={t.text.align} className="flex gap-1.5">
            {textStyleSchema.shape.align.options.map((align) => {
              const Icon = ALIGN_ICONS[align];
              return (
                <IconButton
                  key={align}
                  label={t.text.alignments[align]}
                  aria-pressed={text.align === align}
                  className={TOGGLE}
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
        <ValueRow
          label={t.text.letterSpacing}
          value={text.letterSpacing * 100}
          min={-10}
          max={60}
          limits={{ min: -20, max: 100 }}
          onChange={(value) => change({ letterSpacing: value / 100 }, 'letterSpacing')}
          onCommit={session.closeGesture}
        />
        <ValueRow
          label={t.text.lineHeight}
          value={text.lineHeight * 100}
          min={70}
          max={200}
          step={5}
          limits={{ min: 70, max: 300 }}
          onChange={(value) => change({ lineHeight: value / 100 }, 'lineHeight')}
          onCommit={session.closeGesture}
        />
        <Checkbox
          label={t.text.outline}
          checked={!!outline}
          onChange={(checked) => change({ outline: checked ? DEFAULT_OUTLINE : null })}
        />
        {outline && (
          <>
            <Field label={t.text.outlineColor}>
              {(id) => (
                <ColorInput
                  id={id}
                  value={outline.color}
                  onInput={(color) => change({ outline: { ...outline, color } }, 'outline')}
                  onCommit={session.closeGesture}
                />
              )}
            </Field>
            <ValueRow
              label={t.text.outlineWidth}
              value={outline.width * 100}
              min={1}
              max={30}
              onChange={(width) =>
                change({ outline: { ...outline, width: width / 100 } }, 'outline')
              }
              onCommit={session.closeGesture}
            />
          </>
        )}
        <Checkbox
          label={t.text.shadow}
          checked={!!shadow}
          onChange={(checked) => change({ shadow: checked ? DEFAULT_SHADOW : null })}
        />
        {shadow && (
          <ShadowRows
            shadow={shadow}
            onChange={(next) => change({ shadow: next }, 'shadow')}
            onCommit={session.closeGesture}
          />
        )}
        <Checkbox
          label={t.text.box}
          checked={text.box !== null}
          onChange={(checked) => change({ box: checked ? DEFAULT_BOX : null })}
        />
        {text.box !== null && (
          <>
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
            {(['boxOpacity', 'boxRadius'] as const).map((key) => (
              <ValueRow
                key={key}
                label={t.text[key]}
                value={text[key] * 100}
                min={0}
                max={100}
                onChange={(value) => change({ [key]: value / 100 }, key)}
                onCommit={session.closeGesture}
              />
            ))}
          </>
        )}
      </Section>
    </>
  );
}

interface ShadowRowsProps {
  shadow: TextShadow;
  onChange: (shadow: TextShadow) => void;
  onCommit: () => void;
}

function ShadowRows({ shadow, onChange, onCommit }: ShadowRowsProps) {
  const t = useMessages();
  const rows = [
    { key: 'opacity', label: t.text.shadowOpacity },
    { key: 'blur', label: t.text.shadowBlur },
    { key: 'distance', label: t.text.shadowDistance },
  ] as const;
  return (
    <>
      <Field label={t.text.shadowColor}>
        {(id) => (
          <ColorInput
            id={id}
            value={shadow.color}
            onInput={(color) => onChange({ ...shadow, color })}
            onCommit={onCommit}
          />
        )}
      </Field>
      {rows.map(({ key, label }) => (
        <ValueRow
          key={key}
          label={label}
          value={shadow[key] * 100}
          min={0}
          max={100}
          onChange={(value) => onChange({ ...shadow, [key]: value / 100 })}
          onCommit={onCommit}
        />
      ))}
      <ValueRow
        label={t.text.shadowAngle}
        value={shadow.angle}
        min={-180}
        max={180}
        onChange={(angle) => onChange({ ...shadow, angle })}
        onCommit={onCommit}
      />
    </>
  );
}
