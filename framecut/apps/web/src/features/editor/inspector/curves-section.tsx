import { useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { curvesSchema, curveTable, MAX_CURVE_POINTS } from '@framecut/core';
import type { Clip, CurvePoint, ToneCurves, Track } from '@framecut/core';
import { useMessages } from '@/i18n';
import { Segmented } from '@/ui/segmented';
import { useSession } from '../session/session-context';
import { Section } from './section';

type Channel = keyof ToneCurves;

const CHANNELS = curvesSchema.keyof().options;
const COLORS: Record<Channel, string> = {
  master: 'var(--color-ink)',
  red: '#ff7a6e',
  green: '#6fd08c',
  blue: '#7fb0ff',
};
const STRAIGHT: CurvePoint[] = [
  { x: 0, y: 0 },
  { x: 1, y: 1 },
];
/** Lado del dibujo. Las posiciones se guardan de 0 a 1. */
const SIZE = 200;
/** Distancia mínima entre puntos, y precisión con la que se guardan. */
const GAP = 0.01;
/** A menos de estos píxeles de un punto, se coge ese en vez de crear otro. */
const REACH = 18;

const round = (value: number) => Math.round(value * 1000) / 1000;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Mueve un punto sin que adelante a sus vecinos. */
function movePoint(points: readonly CurvePoint[], index: number, x: number, y: number) {
  const min = (points[index - 1]?.x ?? -GAP) + GAP;
  const max = (points[index + 1]?.x ?? 1 + GAP) - GAP;
  const moved = { x: round(clamp(x, min, max)), y: round(clamp(y, 0, 1)) };
  return points.map((point, other) => (other === index ? moved : point));
}

/** Añade un punto donde quepa y dice cuál es, o `undefined` si no cabe. */
function addPoint(points: readonly CurvePoint[], x: number, y: number) {
  if (points.length >= MAX_CURVE_POINTS) return undefined;
  if (points.some((point) => Math.abs(point.x - x) < GAP)) return undefined;
  const point = { x: round(x), y: round(clamp(y, 0, 1)) };
  const next = [...points, point].sort((a, b) => a.x - b.x);
  return { points: next, index: next.indexOf(point) };
}

export function CurvesSection({ clip, track }: { clip: Clip; track: Track }) {
  const t = useMessages();
  const session = useSession();
  const [channel, setChannel] = useState<Channel>('master');
  const changed = CHANNELS.some((name) => clip.curves[name].length > 0);
  return (
    <Section
      id="curves"
      locked={track.locked}
      onReset={
        changed
          ? () =>
              session.execute({
                type: 'clips.reset',
                payload: { clipId: clip.id, section: 'curves' },
              })
          : undefined
      }
    >
      <Segmented
        label={t.clip.curves.channel}
        value={channel}
        options={CHANNELS.map((name) => ({ value: name, label: t.clip.curves.channels[name] }))}
        onChange={setChannel}
      />
      <CurveEditor clip={clip} channel={channel} locked={track.locked} />
      <p className="text-xs text-muted">{t.clip.curves.hint}</p>
    </Section>
  );
}

interface CurveEditorProps {
  clip: Clip;
  channel: Channel;
  locked: boolean;
}

function CurveEditor({ clip, channel, locked }: CurveEditorProps) {
  const t = useMessages();
  const session = useSession();
  const drawing = useRef<SVGSVGElement>(null);
  const dragged = useRef<number | undefined>(undefined);
  const stored = clip.curves[channel];
  const points = stored.length > 0 ? stored : STRAIGHT;

  const save = (next: CurvePoint[]) =>
    session.execute(
      { type: 'clips.setCurve', payload: { clipId: clip.id, channel, points: next } },
      { mergeKey: `${clip.id}-curve-${channel}` },
    );
  const remove = (index: number) => {
    save(points.length > 2 ? points.filter((_, other) => other !== index) : []);
    session.closeGesture();
  };

  const position = (event: PointerEvent) => {
    const box = drawing.current?.getBoundingClientRect();
    if (!box) return undefined;
    const x = (event.clientX - box.left) / box.width;
    const y = 1 - (event.clientY - box.top) / box.height;
    return { x: clamp(x, 0, 1), y: clamp(y, 0, 1), width: box.width };
  };
  const grab = (event: PointerEvent<SVGSVGElement>) => {
    const at = position(event);
    if (!at || locked || event.button !== 0) return;
    const distances = points.map(({ x, y }) => Math.hypot(x - at.x, y - at.y) * at.width);
    const nearest = distances.indexOf(Math.min(...distances));
    if ((distances[nearest] ?? Infinity) > REACH) {
      const added = addPoint(points, at.x, at.y);
      if (!added) return;
      dragged.current = added.index;
      save(added.points);
    } else {
      dragged.current = nearest;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const drag = (event: PointerEvent<SVGSVGElement>) => {
    const at = position(event);
    if (!at || dragged.current === undefined) return;
    save(movePoint(points, dragged.current, at.x, at.y));
  };
  const release = () => {
    if (dragged.current === undefined) return;
    dragged.current = undefined;
    session.closeGesture();
  };

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const point = points[index];
    if (!point || locked) return;
    const step = event.shiftKey ? 0.05 : 0.01;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    const move = moves[event.key];
    if (move) {
      save(movePoint(points, index, point.x + move[0], point.y + move[1]));
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      remove(index);
    } else if (event.key === 'Enter') {
      const next = points[index + 1] ?? points[index - 1];
      const middle = next && (point.x + next.x) / 2;
      const added =
        middle !== undefined
          ? addPoint(points, middle, curveTable(points, 1001)[Math.round(middle * 1000)] ?? middle)
          : undefined;
      if (added) save(added.points);
      session.closeGesture();
    } else {
      return;
    }
    // Las mismas teclas mueven el cabezal o eliminan el clip.
    event.preventDefault();
    event.stopPropagation();
  };

  const path = curveTable(points, SIZE / 2 + 1)
    .map((y, index) => `${index * 2},${((1 - y) * SIZE).toFixed(1)}`)
    .join(' ');

  return (
    <svg
      ref={drawing}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      className="mx-auto aspect-square w-full max-w-64 cursor-crosshair touch-none overflow-visible rounded-ctl bg-well"
      onPointerDown={grab}
      onPointerMove={drag}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <g stroke="var(--color-line)" vectorEffect="non-scaling-stroke">
        {[0.25, 0.5, 0.75].map((part) => (
          <g key={part}>
            <line x1={part * SIZE} x2={part * SIZE} y1={0} y2={SIZE} />
            <line y1={part * SIZE} y2={part * SIZE} x1={0} x2={SIZE} />
          </g>
        ))}
        <line x1={0} y1={SIZE} x2={SIZE} y2={0} strokeDasharray="4 4" />
      </g>
      <polyline points={path} fill="none" stroke={COLORS[channel]} strokeWidth={2} />
      {points.map(({ x, y }, index) => (
        <circle
          key={index}
          role="slider"
          tabIndex={locked ? -1 : 0}
          aria-label={t.clip.curves.point(index + 1, Math.round(x * 100), Math.round(y * 100))}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(y * 100)}
          aria-disabled={locked}
          cx={x * SIZE}
          cy={(1 - y) * SIZE}
          r={5}
          fill={COLORS[channel]}
          stroke="var(--color-well)"
          strokeWidth={2}
          className="cursor-grab outline-offset-2"
          onDoubleClick={() => !locked && remove(index)}
          onKeyDown={(event) => onKeyDown(event, index)}
          onBlur={session.closeGesture}
        />
      ))}
    </svg>
  );
}
