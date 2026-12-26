import { useRef } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { cx } from '@/ui/cx';

/** De 0 a 1 en los dos ejes, con el cero abajo a la izquierda. */
export interface PlotPoint {
  x: number;
  y: number;
}

/** Lado del dibujo. Las posiciones se guardan de 0 a 1. */
export const POINT_EDITOR_SIZE = 200;
/** Distancia mínima entre puntos, y precisión con la que se guardan. */
const GAP = 0.01;
/** A menos de estos píxeles de un punto, se coge ese en vez de crear otro. */
const REACH = 18;

const round = (value: number) => Math.round(value * 1000) / 1000;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Mueve un punto sin que adelante a sus vecinos. */
function movePoint(points: readonly PlotPoint[], index: number, x: number, y: number) {
  const min = (points[index - 1]?.x ?? -GAP) + GAP;
  const max = (points[index + 1]?.x ?? 1 + GAP) - GAP;
  const moved = { x: round(clamp(x, min, max)), y: round(clamp(y, 0, 1)) };
  return points.map((point, other) => (other === index ? moved : point));
}

/** Añade un punto donde quepa y dice cuál es, o `undefined` si no cabe. */
function addPoint(points: readonly PlotPoint[], x: number, y: number) {
  if (points.some((point) => Math.abs(point.x - x) < GAP)) return undefined;
  const point = { x: round(x), y: round(clamp(y, 0, 1)) };
  const next = [...points, point].sort((a, b) => a.x - b.x);
  return { points: next, index: next.indexOf(point) };
}

interface PointEditorProps {
  points: readonly PlotPoint[];
  maxPoints: number;
  locked: boolean;
  color: string;
  /** El primero y el último solo suben y bajan, y no se pueden quitar. */
  fixedEnds?: boolean;
  /** Altura de la línea en cada punto del eje horizontal. */
  valueAt: (x: number) => number;
  label: (index: number, point: PlotPoint) => string;
  /** Si se da, sustituye al porcentaje que se lee en voz alta. */
  valueText?: (point: PlotPoint) => string;
  /** `dragging`: el puntero sigue apoyado y vendrán más cambios antes de `onCommit`. */
  onChange: (points: PlotPoint[], dragging: boolean) => void;
  onCommit: () => void;
  className?: string;
  /** Guías, por detrás de la línea. */
  children?: ReactNode;
}

/** Línea con puntos que se añaden, se arrastran y se quitan, también con el teclado. */
export function PointEditor({
  points,
  maxPoints,
  locked,
  color,
  fixedEnds = false,
  valueAt,
  label,
  valueText,
  onChange,
  onCommit,
  className,
  children,
}: PointEditorProps) {
  const drawing = useRef<SVGSVGElement>(null);
  const dragged = useRef<number | undefined>(undefined);

  const isFixed = (index: number) => fixedEnds && (index === 0 || index === points.length - 1);
  const move = (index: number, x: number, y: number) =>
    movePoint(points, index, isFixed(index) ? (points[index]?.x ?? x) : x, y);
  const add = (x: number, y: number) =>
    points.length < maxPoints ? addPoint(points, x, y) : undefined;
  const remove = (index: number) => {
    if (isFixed(index)) return;
    onChange(
      points.filter((_, other) => other !== index),
      false,
    );
    onCommit();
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
      const added = add(at.x, at.y);
      if (!added) return;
      dragged.current = added.index;
      onChange(added.points, true);
    } else {
      dragged.current = nearest;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const drag = (event: PointerEvent<SVGSVGElement>) => {
    const at = position(event);
    if (!at || dragged.current === undefined) return;
    onChange(move(dragged.current, at.x, at.y), true);
  };
  const release = () => {
    if (dragged.current === undefined) return;
    dragged.current = undefined;
    onCommit();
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
    const shift = moves[event.key];
    if (shift) {
      onChange(move(index, point.x + shift[0], point.y + shift[1]), false);
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      remove(index);
    } else if (event.key === 'Enter') {
      const next = points[index + 1] ?? points[index - 1];
      const middle = next && (point.x + next.x) / 2;
      const added = middle !== undefined ? add(middle, valueAt(middle)) : undefined;
      if (added) onChange(added.points, false);
      onCommit();
    } else {
      return;
    }
    // Las mismas teclas mueven el cabezal o eliminan el clip.
    event.preventDefault();
    event.stopPropagation();
  };

  const path = Array.from({ length: POINT_EDITOR_SIZE + 1 }, (_, index) => {
    const y = 1 - valueAt(index / POINT_EDITOR_SIZE);
    return `${index},${(y * POINT_EDITOR_SIZE).toFixed(1)}`;
  }).join(' ');

  return (
    <svg
      ref={drawing}
      viewBox={`0 0 ${POINT_EDITOR_SIZE} ${POINT_EDITOR_SIZE}`}
      className={cx(
        'aspect-square w-full cursor-crosshair touch-none overflow-visible rounded-ctl bg-well',
        className,
      )}
      onPointerDown={grab}
      onPointerMove={drag}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <g stroke="var(--color-line)" vectorEffect="non-scaling-stroke">
        {[0.25, 0.5, 0.75].map((part) => (
          <g key={part}>
            <line
              x1={part * POINT_EDITOR_SIZE}
              x2={part * POINT_EDITOR_SIZE}
              y1={0}
              y2={POINT_EDITOR_SIZE}
            />
            <line
              y1={part * POINT_EDITOR_SIZE}
              y2={part * POINT_EDITOR_SIZE}
              x1={0}
              x2={POINT_EDITOR_SIZE}
            />
          </g>
        ))}
        {children}
      </g>
      <polyline points={path} fill="none" stroke={color} strokeWidth={2} />
      {points.map(({ x, y }, index) => (
        <circle
          key={index}
          role="slider"
          tabIndex={locked ? -1 : 0}
          aria-label={label(index, { x, y })}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(y * 100)}
          aria-valuetext={valueText?.({ x, y })}
          aria-disabled={locked}
          cx={x * POINT_EDITOR_SIZE}
          cy={(1 - y) * POINT_EDITOR_SIZE}
          r={5}
          fill={color}
          stroke="var(--color-well)"
          strokeWidth={2}
          className="cursor-grab outline-offset-2"
          onDoubleClick={() => !locked && remove(index)}
          onKeyDown={(event) => onKeyDown(event, index)}
          onBlur={onCommit}
        />
      ))}
    </svg>
  );
}
