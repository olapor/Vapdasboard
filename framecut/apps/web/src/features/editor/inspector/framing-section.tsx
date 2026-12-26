import { FlipHorizontal2, FlipVertical2 } from 'lucide-react';
import { framingSchema, MAX_CROP, neutralFraming } from '@framecut/core';
import type { Crop, Framing, MediaClip, Track } from '@framecut/core';
import { useMessages } from '@/i18n';
import { IconButton } from '@/ui/icon-button';
import { Segmented } from '@/ui/segmented';
import { useSession } from '../session/session-context';
import { Section } from './section';
import { ValueRow } from './value-row';

const SIDES = ['left', 'right', 'top', 'bottom'] as const;

export function FramingSection({ clip, track }: { clip: MediaClip; track: Track }) {
  const t = useMessages();
  const session = useSession();
  const { framing } = clip;
  const change = (changes: Partial<Omit<Framing, 'crop'>>, gesture?: string) =>
    session.execute(
      { type: 'clips.setFraming', payload: { clipId: clip.id, changes } },
      gesture ? { mergeKey: `${clip.id}-${gesture}` } : undefined,
    );
  const crop = (side: keyof Crop, value: number) =>
    session.execute(
      {
        type: 'clips.setFraming',
        payload: { clipId: clip.id, changes: {}, crop: { [side]: value } },
      },
      { mergeKey: `${clip.id}-crop-${side}` },
    );
  const { crop: sides, ...rest } = neutralFraming();
  const changed =
    SIDES.some((side) => framing.crop[side] !== sides[side]) ||
    framing.fit !== rest.fit ||
    framing.flipX ||
    framing.flipY ||
    framing.radius > 0;

  return (
    <Section
      id="framing"
      locked={track.locked}
      onReset={
        changed
          ? () =>
              session.execute({
                type: 'clips.reset',
                payload: { clipId: clip.id, section: 'framing' },
              })
          : undefined
      }
    >
      <Segmented
        label={t.clip.framing.fit}
        value={framing.fit}
        options={framingSchema.shape.fit.options.map((fit) => ({
          value: fit,
          label: t.clip.framing.fits[fit],
        }))}
        onChange={(fit) => change({ fit })}
      />
      <div className="flex items-center justify-between">
        <span className="text-muted">{t.clip.framing.flip}</span>
        <div className="-mr-1.5 flex">
          <IconButton
            label={t.clip.framing.flipX}
            aria-pressed={framing.flipX}
            className="aria-pressed:text-edge"
            onClick={() => change({ flipX: !framing.flipX })}
          >
            <FlipHorizontal2 className="size-4" aria-hidden="true" />
          </IconButton>
          <IconButton
            label={t.clip.framing.flipY}
            aria-pressed={framing.flipY}
            className="aria-pressed:text-edge"
            onClick={() => change({ flipY: !framing.flipY })}
          >
            <FlipVertical2 className="size-4" aria-hidden="true" />
          </IconButton>
        </div>
      </div>
      {SIDES.map((side) => (
        <ValueRow
          key={side}
          label={t.clip.framing.crop[side]}
          value={framing.crop[side] * 100}
          min={0}
          max={MAX_CROP * 100}
          onChange={(value) => crop(side, value / 100)}
          onCommit={session.closeGesture}
        />
      ))}
      <ValueRow
        label={t.clip.framing.radius}
        value={framing.radius * 100}
        min={0}
        max={100}
        onChange={(radius) => change({ radius: radius / 100 }, 'radius')}
        onCommit={session.closeGesture}
      />
    </Section>
  );
}
