import type { Command } from '@framecut/core';
import type { EditorSession } from '../../session/editor-session';
import { shownTime } from '../monitor-frame';
import { canvasLayers, layerAt } from './canvas-layers';
import type { CanvasLayer } from './canvas-layers';
import { boxContains } from './layer-box';
import type { Placement, Point } from './layer-box';
import { move, pinch, scale, spin } from './placement';
import type { Guide, Placed } from './placement';

export type GrabbedPart = 'body' | 'corner' | 'rotate';

/** Atracción del imán y margen para acertar en una capa, en píxeles de pantalla. */
const SNAP_PIXELS = 8;
const HIT_MARGIN = { mouse: 2, touch: 12 };
const DRAG_THRESHOLD = { mouse: 3, touch: 8 };

interface CanvasGestureOptions {
  part: GrabbedPart;
  /** Elemento que recibe la captura. No debe desaparecer durante el gesto. */
  stage: HTMLElement;
  /** Rectángulo del fotograma en pantalla. */
  frame: DOMRect;
  onGuides: (guides: readonly Guide[]) => void;
  /** Se ha tocado sin arrastrar. `undefined` si ahí no hay nada. */
  onTap: (clipId: string | undefined) => void;
}

const CHANGES: Record<GrabbedPart | 'pinch', readonly (keyof Placement)[]> = {
  body: ['x', 'y'],
  corner: ['scale'],
  rotate: ['rotation'],
  pinch: ['x', 'y', 'scale', 'rotation'],
};

/**
 * Sigue uno o dos punteros sobre el monitor. Mientras dura, solo se enseña el resultado; al soltar se
 * aplica con un único comando, así que se deshace de una vez.
 */
export function startCanvasGesture(
  session: EditorSession,
  event: PointerEvent,
  { part, stage, frame, onGuides, onTap }: CanvasGestureOptions,
): void {
  session.playback.pause();
  const { edit, playhead, selection, snapping } = session.store.getState();
  const { document } = edit;
  const time = shownTime(document, playhead);
  const layers = canvasLayers(document, time);
  const pixelRatio = document.settings.width / frame.width;
  const toProject = ({ clientX, clientY }: PointerEvent): Point => ({
    x: (clientX - frame.left) * pixelRatio,
    y: (clientY - frame.top) * pixelRatio,
  });

  const touch = event.pointerType !== 'mouse';
  const margin = HIT_MARGIN[touch ? 'touch' : 'mouse'] * pixelRatio;
  const start = toProject(event);
  const top = layerAt(layers, start, margin);
  const selected = editableSelection(selection, layers);
  // Arrastrar mueve lo seleccionado aunque tenga algo encima; tocar elige siempre lo de arriba.
  const grabbed =
    selected && (part !== 'body' || boxContains(selected.box, start, margin)) ? selected : top;

  const abort = new AbortController();
  const { signal } = abort;
  const pointers = new Map<number, Point>([[event.pointerId, start]]);
  let target: CanvasLayer | undefined = grabbed;
  let mode: GrabbedPart | 'pinch' = part;
  /** Dónde estaba cada puntero al empezar el movimiento actual. */
  let origin = new Map(pointers);
  let active = false;
  let command: Command | null = null;

  const context = () => ({
    frame: document.settings,
    boxOf: target?.boxOf ?? (() => ({ center: start, width: 0, height: 0, rotation: 0 })),
    tolerance: snapping ? SNAP_PIXELS * pixelRatio : 0,
  });

  const place = (base: Placement): Placed | undefined => {
    const [from, otherFrom] = [...origin.values()];
    const [to, otherTo] = [...origin.keys()].map((id) => pointers.get(id));
    if (!from || !to) return undefined;
    switch (mode) {
      case 'body':
        return move(base, { x: to.x - from.x, y: to.y - from.y }, context());
      case 'corner':
        return scale(base, from, to, context());
      case 'rotate':
        return spin(base, from, to, context());
      case 'pinch':
        return otherFrom && otherTo
          ? pinch(base, [from, otherFrom], [to, otherTo], context())
          : undefined;
    }
  };

  const update = () => {
    const result = target && place(target.placement);
    if (!target || !result) return;
    const values = Object.fromEntries(
      CHANGES[mode].map((property) => [property, result.placement[property]]),
    );
    command = { type: 'clips.setProperties', payload: { clipId: target.clip.id, time, values } };
    session.preview(command);
    onGuides(result.guides);
  };

  const finish = (committed: boolean) => {
    abort.abort();
    onGuides([]);
    if (active) {
      session.preview(null);
      if (committed && command) session.execute(command);
    } else if (committed && part === 'body') {
      onTap(top?.clip.id);
    }
  };

  const activate = () => {
    active = true;
    if (target) session.select({ kind: 'clips', ids: [target.clip.id] });
  };

  const listen = (type: string, listener: (event: PointerEvent) => void) =>
    window.addEventListener(type, (raw) => listener(raw as PointerEvent), {
      signal,
      capture: true,
    });

  listen('pointerdown', (other) => {
    if (!stage.contains(other.target as Node)) return;
    // El segundo dedo se une a este gesto; un tercero no hace nada.
    other.stopPropagation();
    other.preventDefault();
    if (pointers.size > 1 || other.pointerType !== 'touch') return;
    pointers.set(other.pointerId, toProject(other));
    target = selected ?? target ?? layerAt(layers, toProject(other), margin);
    mode = 'pinch';
    // Empieza de nuevo desde lo guardado: mezclar los dos movimientos daría un salto.
    origin = new Map(pointers);
    stage.setPointerCapture(other.pointerId);
    activate();
  });
  listen('pointermove', (moved) => {
    if (!pointers.has(moved.pointerId)) return;
    pointers.set(moved.pointerId, toProject(moved));
    if (!active) {
      const threshold = DRAG_THRESHOLD[touch ? 'touch' : 'mouse'];
      if (Math.hypot(moved.clientX - event.clientX, moved.clientY - event.clientY) < threshold) {
        return;
      }
      activate();
    }
    update();
  });
  listen('pointerup', (up) => {
    if (pointers.has(up.pointerId)) finish(true);
  });
  listen('pointercancel', (canceled) => {
    if (pointers.has(canceled.pointerId)) finish(false);
  });
  window.addEventListener(
    'keydown',
    (key) => {
      if (key.key !== 'Escape' || !active) return;
      key.preventDefault();
      key.stopPropagation();
      finish(false);
    },
    { signal, capture: true },
  );
  stage.setPointerCapture(event.pointerId);
}

function editableSelection(
  selection: ReturnType<EditorSession['store']['getState']>['selection'],
  layers: readonly CanvasLayer[],
): CanvasLayer | undefined {
  if (selection?.kind !== 'clips' || selection.ids.length !== 1) return undefined;
  const layer = layers.find(({ clip }) => clip.id === selection.ids[0]);
  return layer?.track.locked ? undefined : layer;
}
