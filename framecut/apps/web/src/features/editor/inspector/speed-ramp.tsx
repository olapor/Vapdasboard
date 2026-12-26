import { useRef } from 'react';
import {
  clipContains,
  MAX_SPEED,
  MAX_SPEED_POINTS,
  RAMP_PRESETS,
  rampFrom,
  rampShape,
  sourceTime,
  speedAtSource,
} from '@framecut/core';
import type { MediaClip, RampPreset, RampShape } from '@framecut/core';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';
import { Segmented } from '@/ui/segmented';
import { useEditor, useSession } from '../session/session-context';
import { POINT_EDITOR_SIZE, PointEditor } from './point-editor';
import type { PlotPoint } from './point-editor';

const PRESETS = Object.keys(RAMP_PRESETS) as RampPreset[];

/** Escala logarítmica: el doble y la mitad quedan igual de lejos de la velocidad normal, en el centro. */
const toHeight = (speed: number) => 0.5 + Math.log(speed) / Math.log(MAX_SPEED) / 2;
const toSpeed = (height: number) => {
  const speed = MAX_SPEED ** ((height - 0.5) * 2);
  return Math.round(speed * 100) / 100;
};
const toPlot = ({ x, speed }: RampShape): PlotPoint => ({ x, y: toHeight(speed) });
const toShape = ({ x, y }: PlotPoint): RampShape => ({ x, speed: toSpeed(y) });

/** Velocidades con línea de referencia. */
const GUIDES = [5, 2, 1, 0.5, 0.2];

const sameShape = (a: readonly RampShape[], b: readonly RampShape[]) =>
  a.length === b.length &&
  a.every((point, index) => {
    const other = b[index];
    return (
      other && Math.abs(point.x - other.x) < 0.001 && Math.abs(point.speed - other.speed) < 0.001
    );
  });

/** Una sola velocidad, o una que cambia a lo largo del clip. */
export function SpeedMode({ clip, onFixed }: { clip: MediaClip; onFixed: () => void }) {
  const t = useMessages();
  const session = useSession();
  return (
    <Segmented
      label={t.clip.ramp.mode}
      value={clip.ramp ? 'ramp' : 'fixed'}
      options={[
        { value: 'fixed', label: t.clip.ramp.fixed },
        { value: 'ramp', label: t.clip.ramp.curve },
      ]}
      onChange={(mode) => {
        if (mode === 'fixed') return clip.ramp && onFixed();
        if (clip.ramp) return;
        // Empieza plana, a la velocidad que tenía: nada cambia hasta mover un punto.
        const flat = [0, 0.25, 0.5, 0.75, 1].map((x) => ({ x, speed: clip.speed }));
        const ramp = rampFrom(clip, flat);
        session.execute({ type: 'clips.setSpeedRamp', payload: { clipId: clip.id, ramp } });
      }}
    />
  );
}

export function SpeedRamp({ clip, locked }: { clip: MediaClip; locked: boolean }) {
  const t = useMessages();
  const session = useSession();
  const pending = useRef<PlotPoint[] | null>(null);
  const shape = rampShape(clip);
  /** Por dónde va el cabezal, de 0 a 1 en lo que se usa del original. */
  const position = useEditor(({ playhead }) =>
    clipContains(clip, playhead)
      ? (sourceTime(clip, playhead) - clip.sourceIn) / (clip.sourceOut - clip.sourceIn)
      : undefined,
  );

  const command = (points: readonly RampShape[]) => ({
    type: 'clips.setSpeedRamp' as const,
    payload: { clipId: clip.id, ramp: rampFrom(clip, points) },
  });

  return (
    <>
      <div
        role="group"
        aria-label={t.clip.ramp.presets}
        className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-1.5"
      >
        {PRESETS.map((name) => {
          const preset = RAMP_PRESETS[name];
          const pressed = sameShape(shape, preset);
          return (
            <button
              key={name}
              type="button"
              aria-pressed={pressed}
              onClick={() => session.execute(command(preset))}
              className={cx(
                'flex flex-col items-center gap-1 rounded-ctl bg-raised p-1.5 text-xs font-medium hover:bg-hover',
                pressed && 'outline-2 outline-edge',
              )}
            >
              <svg viewBox="-3 -3 66 36" className="w-full text-edge" aria-hidden="true">
                <polyline
                  points={preset
                    .map(toPlot)
                    .map(({ x, y }) => `${x * 60},${(1 - y) * 30}`)
                    .join(' ')}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinejoin="round"
                />
              </svg>
              {t.clip.ramp.names[name]}
            </button>
          );
        })}
      </div>
      <PointEditor
        points={shape.map(toPlot)}
        maxPoints={MAX_SPEED_POINTS}
        locked={locked}
        fixedEnds
        color="var(--color-edge)"
        valueAt={(x) =>
          toHeight(speedAtSource(clip, clip.sourceIn + x * (clip.sourceOut - clip.sourceIn)))
        }
        label={(index) => t.clip.ramp.point(index + 1)}
        valueText={({ x, y }) =>
          t.clip.ramp.value(t.clip.ramp.times(toSpeed(y)), Math.round(x * 100))
        }
        onChange={(points, dragging) => {
          const change = command(points.map(toShape));
          if (!dragging) {
            session.execute(change, { mergeKey: `${clip.id}-ramp` });
            return;
          }
          // El clip cambia de largo y empuja a los siguientes: hasta soltar solo se enseña, para que
          // volver atrás con el dedo los devuelva a su sitio.
          pending.current = points;
          session.preview(change);
        }}
        onCommit={() => {
          const points = pending.current;
          pending.current = null;
          if (points) {
            session.preview(null);
            session.execute(command(points.map(toShape)));
          }
          session.closeGesture();
        }}
      >
        {GUIDES.map((speed) => {
          const y = (1 - toHeight(speed)) * POINT_EDITOR_SIZE;
          return (
            <g key={speed}>
              {speed === 1 && (
                <line x1={0} x2={POINT_EDITOR_SIZE} y1={y} y2={y} stroke="var(--color-control)" />
              )}
              <text
                x={10}
                y={y - 3}
                fontSize={9}
                stroke="none"
                fill="var(--color-muted)"
                aria-hidden="true"
              >
                {t.clip.ramp.times(speed)}
              </text>
            </g>
          );
        })}
        {position !== undefined && (
          <line
            x1={position * POINT_EDITOR_SIZE}
            x2={position * POINT_EDITOR_SIZE}
            y1={0}
            y2={POINT_EDITOR_SIZE}
            stroke="var(--color-ink)"
          />
        )}
      </PointEditor>
      <p className="text-xs text-muted">{t.clip.ramp.hint}</p>
    </>
  );
}
