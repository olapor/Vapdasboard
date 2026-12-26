import { ChevronLeft, ChevronRight, Diamond, Spline } from 'lucide-react';
import {
  clipContains,
  frameDuration,
  keyframeIndexAt,
  keyframeTimes,
  PROPERTY_RANGES,
  valueAt,
} from '@framecut/core';
import type { AnimatableProperty, Clip } from '@framecut/core';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';
import { IconButton } from '@/ui/icon-button';
import { useDocument, useEditor, useSession } from '../session/session-context';
import { ValueRow } from './value-row';

/** Cómo se muestra cada propiedad: el documento guarda fracciones y aquí se ven porcentajes. */
interface Display {
  factor: number;
  unit: string;
  min: number;
  max: number;
}

const DISPLAY: Record<AnimatableProperty, Display> = {
  x: { factor: 100, unit: '%', min: -100, max: 100 },
  y: { factor: 100, unit: '%', min: -100, max: 100 },
  scale: { factor: 100, unit: '%', min: 1, max: 300 },
  rotation: { factor: 1, unit: '°', min: -180, max: 180 },
  opacity: { factor: 100, unit: '%', min: 0, max: 100 },
  volume: { factor: 100, unit: '%', min: 0, max: 200 },
};

interface PropertyRowProps {
  clip: Clip;
  property: AnimatableProperty;
}

/** Valor de una propiedad en el cabezal, con sus keyframes. */
export function PropertyRow({ clip, property }: PropertyRowProps) {
  const t = useMessages();
  const session = useSession();
  const frame = useDocument((document) => frameDuration(document.settings.frameRate));
  const value = useEditor(({ playhead }) => valueAt(clip, property, playhead));
  const inside = useEditor(({ playhead }) => clipContains(clip, playhead));
  const list = clip.keyframes[property];
  const index = useEditor(({ playhead }) => keyframeIndexAt(list, playhead - clip.start, frame));
  const current = list?.[index];
  const name = t.clip.properties[property];
  const { factor, unit, min, max } = DISPLAY[property];
  const range = PROPERTY_RANGES[property];

  const target = () => ({
    clipId: clip.id,
    property,
    time: session.store.getState().playhead,
  });

  return (
    <div>
      <ValueRow
        label={`${name} (${unit})`}
        value={value * factor}
        min={min}
        max={max}
        limits={{ min: range.min * factor, max: range.max * factor }}
        disabled={!!list && !inside}
        onChange={(next) =>
          session.execute(
            {
              type: 'clips.setProperties',
              payload: {
                clipId: clip.id,
                time: session.store.getState().playhead,
                values: { [property]: next / factor },
              },
            },
            { mergeKey: `${clip.id}-${property}` },
          )
        }
        onCommit={session.closeGesture}
      >
        <IconButton
          label={current ? t.clip.keyframes.remove(name) : t.clip.keyframes.add(name)}
          aria-pressed={!!current}
          aria-disabled={!inside}
          className="-mr-1.5 aria-pressed:text-edge"
          onClick={() =>
            session.execute({
              type: current ? 'keyframes.remove' : 'keyframes.add',
              payload: target(),
            })
          }
        >
          <Diamond className={cx('size-4', !!current && 'fill-current')} aria-hidden="true" />
        </IconButton>
      </ValueRow>
      {list && !inside && <p className="text-xs text-muted">{t.clip.keyframes.outside}</p>}
      {list && (
        <div className="flex items-center gap-1">
          <KeyframeJump clip={clip} property={property} direction={-1} />
          <KeyframeJump clip={clip} property={property} direction={1} />
          <button
            type="button"
            aria-pressed={current?.curve === 'smooth'}
            aria-disabled={!current}
            className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-ctl px-2 text-xs hover:bg-hover aria-disabled:opacity-40 aria-disabled:hover:bg-transparent aria-pressed:text-edge pointer-coarse:h-11"
            onClick={() => {
              if (!current) return;
              const curve = current.curve === 'smooth' ? 'linear' : 'smooth';
              session.execute({ type: 'keyframes.setCurve', payload: { ...target(), curve } });
            }}
          >
            <Spline className="size-4" aria-hidden="true" /> {t.clip.keyframes.smooth}
          </button>
        </div>
      )}
    </div>
  );
}

interface KeyframeJumpProps extends PropertyRowProps {
  direction: -1 | 1;
}

function KeyframeJump({ clip, property, direction }: KeyframeJumpProps) {
  const t = useMessages();
  const session = useSession();
  const frame = useDocument((document) => frameDuration(document.settings.frameRate));
  const times = keyframeTimes(clip, frame, [property]);
  const target = useEditor(({ playhead }) =>
    direction === 1
      ? times.find((time) => time > playhead)
      : times.findLast((time) => time < playhead),
  );
  const Icon = direction === 1 ? ChevronRight : ChevronLeft;
  const label = t.clip.keyframes[direction === 1 ? 'next' : 'previous'];
  return (
    <IconButton
      label={label(t.clip.properties[property])}
      aria-disabled={target === undefined}
      onClick={() => target !== undefined && session.seek(target)}
    >
      <Icon className="size-4" aria-hidden="true" />
    </IconButton>
  );
}
