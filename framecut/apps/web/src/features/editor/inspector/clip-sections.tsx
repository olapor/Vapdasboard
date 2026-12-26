import { Plus, X } from 'lucide-react';
import {
  blendModeSchema,
  colorSchema,
  effectTypeSchema,
  findClip,
  flicksToSeconds,
  frameDuration,
  IDENTITY_TRANSFORM,
  MAX_SPEED,
  MIN_SPEED,
  NEUTRAL_COLOR,
  parseTimecode,
  formatTimecode,
  secondsToFlicks,
} from '@framecut/core';
import type { AnimatableProperty, Clip, ClipSection, MediaClip, Track } from '@framecut/core';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Checkbox } from '@/ui/checkbox';
import { CommitInput } from '@/ui/commit-input';
import { Field } from '@/ui/field';
import { IconButton } from '@/ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/ui/menu';
import { useDocument, useSession, useVisibleDocument } from '../session/session-context';
import { ChromaSection } from './chroma-section';
import { CurvesSection } from './curves-section';
import { differs } from './differs';
import { FiltersSection } from './filters-section';
import { FramingSection } from './framing-section';
import { PropertyRow } from './property-row';
import { Section } from './section';
import { SoundTools } from './sound-tools';
import { SpeedMode, SpeedRamp } from './speed-ramp';
import { ValueRow } from './value-row';

interface SectionProps<T extends Clip = Clip> {
  clip: T;
  track: Track;
}

const TRANSFORM = ['x', 'y', 'scale', 'rotation', 'opacity'] as const;
const INITIAL_EFFECT = 0.5;
/** Recorrido del deslizador de los fundidos. Escribiendo se admiten más largos. */
const FADE_SLIDER_SECONDS = 10;

/** Acción de restablecer, o `undefined` si no hay nada que restablecer. */
function useReset(clip: Clip) {
  const session = useSession();
  return (section: ClipSection, changed: boolean) =>
    changed
      ? () => session.execute({ type: 'clips.reset', payload: { clipId: clip.id, section } })
      : undefined;
}

const animated = (clip: Clip, properties: readonly AnimatableProperty[]) =>
  properties.some((property) => clip.keyframes[property]);

export function TimeSection({
  clip: stored,
  track,
  hasSpeed,
}: SectionProps & { hasSpeed: boolean }) {
  const t = useMessages();
  // Mientras se arrastra un punto de la curva o el propio clip, se ve cómo va quedando.
  const clip = useVisibleDocument((document) => findClip(document, stored.id)?.clip) ?? stored;
  const session = useSession();
  const frameRate = useDocument((document) => document.settings.frameRate);
  const audible = useDocument((document) => {
    const asset = clip.kind === 'media' ? document.assets[clip.assetId] : undefined;
    return !!asset && asset.kind !== 'image' && asset.audio !== null;
  });
  const paced = clip.kind === 'media' && hasSpeed ? clip : undefined;
  const changesSpeed = !!paced && (paced.speed !== 1 || !!paced.ramp);

  const commitTime = (apply: (time: number) => void) => (text: string) => {
    const time = parseTimecode(text, frameRate);
    if (time === undefined) return t.timeline.timecodeError;
    apply(time);
    return undefined;
  };
  const setSpeed = (value: number) =>
    session.execute({ type: 'clips.setSpeed', payload: { clipId: clip.id, speed: value } });

  return (
    <Section id="time" locked={track.locked} onReset={changesSpeed ? () => setSpeed(1) : undefined}>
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
      {paced && <SpeedMode clip={paced} onFixed={() => setSpeed(1)} />}
      {paced?.ramp && <SpeedRamp clip={paced} locked={track.locked} />}
      {paced && !paced.ramp && (
        <Field label={t.clip.speed}>
          {(id) => (
            <CommitInput
              id={id}
              className="field tabular-nums"
              inputMode="decimal"
              autoComplete="off"
              value={String(Math.round(paced.speed * 1000) / 10)}
              onCommit={(text) => {
                const value = Number(text.trim().replace(',', '.')) / 100;
                if (!(value >= MIN_SPEED && value <= MAX_SPEED)) {
                  return t.clip.speedError(MIN_SPEED * 100, MAX_SPEED * 100);
                }
                setSpeed(value);
                return undefined;
              }}
            />
          )}
        </Field>
      )}
      {paced && changesSpeed && audible && (
        <Checkbox
          label={t.clip.keepPitch}
          checked={paced.audio.keepPitch !== false}
          onChange={(keepPitch) =>
            session.execute({ type: 'clips.setKeepPitch', payload: { clipId: clip.id, keepPitch } })
          }
        />
      )}
    </Section>
  );
}

/** Colocación, mezcla con lo de debajo y, si es una imagen, qué parte de ella se ve. */
export function TransformSection({ clip, track }: SectionProps) {
  const t = useMessages();
  const session = useSession();
  const reset = useReset(clip);
  const changed =
    differs(clip.transform, IDENTITY_TRANSFORM) ||
    animated(clip, TRANSFORM) ||
    clip.blend !== 'normal';
  return (
    <>
      <Section id="transform" locked={track.locked} onReset={reset('transform', changed)}>
        {TRANSFORM.map((property) => (
          <PropertyRow key={property} clip={clip} property={property} />
        ))}
        <Field label={t.clip.blend}>
          {(id) => (
            <select
              id={id}
              className="field"
              value={clip.blend}
              onChange={(event) => {
                const blend = blendModeSchema.options.find((mode) => mode === event.target.value);
                if (!blend) return;
                session.execute({ type: 'clips.setBlend', payload: { clipId: clip.id, blend } });
              }}
            >
              {blendModeSchema.options.map((mode) => (
                <option key={mode} value={mode}>
                  {t.clip.blends[mode]}
                </option>
              ))}
            </select>
          )}
        </Field>
      </Section>
      {clip.kind === 'media' && <FramingSection clip={clip} track={track} />}
      {clip.kind === 'media' && <ChromaSection clip={clip} track={track} />}
    </>
  );
}

export function ColorSection({ clip, track }: SectionProps<MediaClip>) {
  return (
    <>
      <FiltersSection clip={clip} track={track} />
      <AdjustmentsSection clip={clip} track={track} />
      <CurvesSection clip={clip} track={track} />
    </>
  );
}

function AdjustmentsSection({ clip, track }: SectionProps) {
  const t = useMessages();
  const session = useSession();
  const reset = useReset(clip);
  return (
    <Section
      id="color"
      locked={track.locked}
      onReset={reset('color', differs(clip.color, NEUTRAL_COLOR))}
    >
      {colorSchema.keyof().options.map((key) => (
        <ValueRow
          key={key}
          label={t.clip.color[key]}
          value={clip.color[key] * 100}
          min={-100}
          max={100}
          onChange={(value) =>
            session.execute(
              {
                type: 'clips.setColor',
                payload: { clipId: clip.id, changes: { [key]: value / 100 } },
              },
              { mergeKey: `${clip.id}-${key}` },
            )
          }
          onCommit={session.closeGesture}
        />
      ))}
    </Section>
  );
}

export function EffectsSection({ clip, track }: SectionProps) {
  const t = useMessages();
  const session = useSession();
  const reset = useReset(clip);
  const available = effectTypeSchema.options.filter(
    (type) =>
      !clip.effects.some((effect) => effect.type === type) &&
      // Un texto no tiene imagen con la que llenar el fondo.
      !(type === 'backdrop' && clip.kind === 'text'),
  );
  return (
    <Section id="effects" locked={track.locked} onReset={reset('effects', clip.effects.length > 0)}>
      {clip.effects.map(({ type, amount }) => (
        <ValueRow
          key={type}
          label={t.clip.effects[type]}
          value={amount * 100}
          min={0}
          max={100}
          onChange={(value) =>
            session.execute(
              {
                type: 'clips.setEffect',
                payload: { clipId: clip.id, effect: { type, amount: value / 100 } },
              },
              { mergeKey: `${clip.id}-${type}` },
            )
          }
          onCommit={session.closeGesture}
        >
          <IconButton
            label={t.clip.removeEffect(t.clip.effects[type])}
            className="-mr-1.5"
            onClick={() =>
              session.execute({ type: 'clips.removeEffect', payload: { clipId: clip.id, type } })
            }
          >
            <X className="size-4" aria-hidden="true" />
          </IconButton>
        </ValueRow>
      ))}
      {available.length > 0 && (
        <Menu>
          <MenuTrigger asChild>
            <Button variant="secondary" className="self-start">
              <Plus className="size-4" aria-hidden="true" /> {t.clip.addEffect}
            </Button>
          </MenuTrigger>
          <MenuContent align="start">
            {available.map((type) => (
              <MenuItem
                key={type}
                onSelect={() =>
                  session.execute({
                    type: 'clips.setEffect',
                    payload: { clipId: clip.id, effect: { type, amount: INITIAL_EFFECT } },
                  })
                }
              >
                {t.clip.effects[type]}
              </MenuItem>
            ))}
          </MenuContent>
        </Menu>
      )}
    </Section>
  );
}

export function AudioSection({ clip, track }: SectionProps<MediaClip>) {
  const reset = useReset(clip);
  const { volume, fadeIn, fadeOut } = clip.audio;
  const changed = volume !== 1 || fadeIn > 0 || fadeOut > 0 || animated(clip, ['volume']);
  return (
    <Section id="audio" locked={track.locked} onReset={reset('audio', changed)}>
      <PropertyRow clip={clip} property="volume" />
      <FadeRow clip={clip} edge="fadeIn" />
      <FadeRow clip={clip} edge="fadeOut" />
      <SoundTools clip={clip} />
    </Section>
  );
}

function FadeRow({ clip, edge }: { clip: MediaClip; edge: 'fadeIn' | 'fadeOut' }) {
  const t = useMessages();
  const session = useSession();
  const frame = useDocument((document) => frameDuration(document.settings.frameRate));
  const other = clip.audio[edge === 'fadeIn' ? 'fadeOut' : 'fadeIn'];
  const available = flicksToSeconds(clip.duration - other);
  return (
    <ValueRow
      label={t.clip[edge]}
      value={flicksToSeconds(clip.audio[edge])}
      min={0}
      max={Math.min(FADE_SLIDER_SECONDS, available)}
      step={flicksToSeconds(frame)}
      limits={{ min: 0, max: available }}
      onChange={(seconds) =>
        session.execute(
          {
            type: 'clips.setFade',
            payload: { clipId: clip.id, edge, duration: secondsToFlicks(seconds) },
          },
          { mergeKey: `${clip.id}-${edge}` },
        )
      }
      onCommit={session.closeGesture}
    />
  );
}
