import { useEffect, useRef, useState } from 'react';
import type { PointerEvent, ReactNode } from 'react';
import { RotateCw } from '@/ui/icons';
import type { ProjectDocument } from '@framecut/core';
import { FrameShape } from '@/features/projects/frame-shape';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';
import { useMediaQuery } from '@/ui/use-media-query';
import { useEditor, useSession, useVisibleDocument } from '../../session/session-context';
import { useClipTitle } from '../../timeline/clip-title';
import { shownTime } from '../monitor-frame';
import { startCanvasGesture } from './canvas-gesture';
import type { GrabbedPart } from './canvas-gesture';
import { canvasLayers } from './canvas-layers';
import type { CanvasLayer } from './canvas-layers';
import { InlineTextEditor } from './inline-text-editor';
import { pointInBox } from './layer-box';
import type { Point } from './layer-box';
import { forgetTextSizes } from './measure-text';
import { nudgeLayer } from './nudge';
import type { Guide } from './placement';

const DOUBLE_TAP = 400;
/** Lado mínimo de lo que rodean los tiradores: si no, taparían una capa pequeña. */
const MIN_BOX = 36;
const ROTATE_DISTANCE = 30;
/** Los tiradores de una capa que se sale de la pantalla se quedan en el borde, a mano. */
const EDGE_MARGIN = 10;

interface View {
  /** Del área del monitor, en píxeles de pantalla. */
  width: number;
  height: number;
  /** Del fotograma dentro de ella. */
  left: number;
  top: number;
  scale: number;
}

/** Selección, tiradores, guías y edición de texto encima de la imagen. */
export function CanvasOverlay({ children }: { children?: ReactNode }) {
  const session = useSession();
  const document = useVisibleDocument((current) => current);
  const { width, height } = document.settings;
  // Reproduciendo no hay tiradores: habría que recolocarlos en cada fotograma.
  const time = useEditor(({ playing, playhead }) => (playing ? null : playhead));
  const selection = useEditor((state) => state.selection);
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const view = useView(stageRef, frameRef, width);
  const [guides, setGuides] = useState<readonly Guide[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const lastTap = useRef<{ clipId: string; at: number }>(undefined);
  useFontMeasures();

  const layers = time === null || !view ? [] : canvasLayers(document, shownTime(document, time));
  const ids = selection?.kind === 'clips' ? selection.ids : [];
  const chosen = layers.filter(({ clip }) => ids.includes(clip.id));
  const [only] = ids.length === 1 ? chosen : [];
  const edited = only?.clip.id === editing && only.clip.kind === 'text' ? only : undefined;

  const grab = (part: GrabbedPart, event: PointerEvent) => {
    const stage = stageRef.current;
    const frame = frameRef.current;
    if (event.button !== 0 || !stage || !frame) return;
    event.stopPropagation();
    startCanvasGesture(session, event.nativeEvent, {
      part,
      stage,
      frame: frame.getBoundingClientRect(),
      onGuides: setGuides,
      onTap(clipId) {
        session.select(clipId === undefined ? null : { kind: 'clips', ids: [clipId] });
        const now = performance.now();
        const last = lastTap.current;
        const again = last?.clipId === clipId && now - (last?.at ?? 0) < DOUBLE_TAP;
        lastTap.current = clipId === undefined ? undefined : { clipId, at: now };
        if (again && clipId !== undefined) setEditing(clipId);
      },
    });
  };

  return (
    <div
      ref={stageRef}
      data-canvas-stage
      className="absolute inset-0 touch-none overflow-hidden p-3 select-none sm:px-5 sm:pt-5"
      onPointerDown={(event) => grab('body', event)}
    >
      <FrameShape width={width} height={height} className="h-full w-full">
        <div ref={frameRef} className="relative size-full">
          {children}
        </div>
      </FrameShape>
      {view && (
        <>
          <GuideLines guides={guides} view={view} document={document} />
          {chosen.map((layer) =>
            layer === edited ? null : <Outline key={layer.clip.id} layer={layer} view={view} />,
          )}
          {only && !only.track.locked && !edited && (
            <SelectedLayer
              key={only.clip.id}
              layer={only}
              view={view}
              document={document}
              grab={grab}
              onEdit={() => setEditing(only.clip.id)}
            />
          )}
          {edited && !edited.track.locked && (
            <InlineTextEditor
              key={edited.clip.id}
              layer={edited}
              document={document}
              view={view}
              onClose={() => setEditing(null)}
            />
          )}
        </>
      )}
    </div>
  );
}

function useView(
  stageRef: React.RefObject<HTMLElement | null>,
  frameRef: React.RefObject<HTMLElement | null>,
  projectWidth: number,
): View | undefined {
  const [size, setSize] = useState<Omit<View, 'scale'> & { frameWidth: number }>();
  useEffect(() => {
    const stage = stageRef.current;
    const frame = frameRef.current;
    if (!stage || !frame) return;
    const observer = new ResizeObserver(() => {
      const outer = stage.getBoundingClientRect();
      const inner = frame.getBoundingClientRect();
      setSize({
        width: outer.width,
        height: outer.height,
        left: inner.left - outer.left,
        top: inner.top - outer.top,
        frameWidth: inner.width,
      });
    });
    observer.observe(stage);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [stageRef, frameRef]);
  return size && size.frameWidth > 0
    ? { ...size, scale: size.frameWidth / projectWidth }
    : undefined;
}

/** Vuelve a medir los textos cuando llega una letra que faltaba. */
function useFontMeasures() {
  const [, setLoads] = useState(0);
  useEffect(() => {
    const onLoaded = () => {
      forgetTextSizes();
      setLoads((loads) => loads + 1);
    };
    window.document.fonts.addEventListener('loadingdone', onLoaded);
    return () => window.document.fonts.removeEventListener('loadingdone', onLoaded);
  }, []);
}

export const toScreen = ({ x, y }: Point, view: View): Point => ({
  x: view.left + x * view.scale,
  y: view.top + y * view.scale,
});

function GuideLines({
  guides,
  view,
  document,
}: {
  guides: readonly Guide[];
  view: View;
  document: ProjectDocument;
}) {
  const { width, height } = document.settings;
  return guides.map(({ axis, at }) => {
    const { x, y } = toScreen(axis === 'x' ? { x: at, y: 0 } : { x: 0, y: at }, view);
    return (
      <div
        key={`${axis}${at}`}
        data-guide={axis}
        className="pointer-events-none absolute bg-edge"
        style={
          axis === 'x'
            ? { left: x - 0.5, top: y, width: 1, height: height * view.scale }
            : { left: x, top: y - 0.5, width: width * view.scale, height: 1 }
        }
      />
    );
  });
}

function boxStyle({ box }: CanvasLayer, view: View) {
  const { x, y } = toScreen(box.center, view);
  const width = Math.max(1, box.width * view.scale);
  const height = Math.max(1, box.height * view.scale);
  return {
    left: x - width / 2,
    top: y - height / 2,
    width,
    height,
    transform: `rotate(${box.rotation}deg)`,
  };
}

/** Lo que se ve de la caja. Lo que sobresale del monitor quedaría, para la página, encima de otros botones. */
function reachStyle(layer: CanvasLayer, view: View) {
  const style = boxStyle(layer, view);
  if (layer.box.rotation % 360 !== 0) return style;
  const left = Math.min(view.width - 1, Math.max(0, style.left));
  const top = Math.min(view.height - 1, Math.max(0, style.top));
  return {
    left,
    top,
    width: Math.max(1, Math.min(view.width, style.left + style.width) - left),
    height: Math.max(1, Math.min(view.height, style.top + style.height) - top),
  };
}

function Outline({ layer, view }: { layer: CanvasLayer; view: View }) {
  return (
    <div
      data-canvas-outline
      className={cx(
        'pointer-events-none absolute outline',
        layer.track.locked ? 'outline-muted outline-dashed' : 'outline-edge',
      )}
      style={boxStyle(layer, view)}
    />
  );
}

/** Píxeles que quedan libres entre las asas. */
const FREE = 28;

const CORNERS = [
  { u: -0.5, v: -0.5, cursor: 45 },
  { u: 0.5, v: -0.5, cursor: 135 },
  { u: 0.5, v: 0.5, cursor: 45 },
  { u: -0.5, v: 0.5, cursor: 135 },
] as const;

/** El cursor de escalar que apunta en la dirección de una esquina ya girada. */
const resizeCursor = (degrees: number) =>
  ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][
    (((Math.round(degrees / 45) % 4) + 4) % 4) as 0 | 1 | 2 | 3
  ];

interface SelectedLayerProps {
  layer: CanvasLayer;
  view: View;
  document: ProjectDocument;
  grab: (part: GrabbedPart, event: PointerEvent) => void;
  onEdit: () => void;
}

function SelectedLayer({ layer, view, document, grab, onEdit }: SelectedLayerProps) {
  const t = useMessages();
  const session = useSession();
  const { clip } = layer;
  const title = useClipTitle(
    clip,
    clip.kind === 'media' ? document.assets[clip.assetId] : undefined,
  );
  const body = useRef<HTMLButtonElement>(null);

  // Tras elegirla en la imagen, las flechas ya la mueven. Si se eligió en otro sitio, el foco no se toca.
  useEffect(() => {
    const stage = body.current?.parentElement;
    if (stage?.matches(':hover') && !stage.contains(window.document.activeElement)) {
      const active = window.document.activeElement;
      if (active === window.document.body || active?.closest('[data-editor-panel="monitor"]')) {
        body.current?.focus({ preventScroll: true });
      }
    }
  }, []);

  // Alrededor de algo pequeño, las asas se apartan: si lo taparan, no se podría mover ni escribir en él.
  const grip = useMediaQuery('(pointer: coarse)') ? 40 : 24;
  const narrow = layer.box.width * view.scale < grip * 2 + FREE;
  const reachable = {
    ...layer.box,
    width: Math.max(layer.box.width, MIN_BOX / view.scale),
    height: Math.max(layer.box.height, (narrow ? grip + FREE : MIN_BOX) / view.scale),
  };
  const within = ({ x, y }: Point): Point => ({
    x: Math.min(view.width - EDGE_MARGIN, Math.max(EDGE_MARGIN, x)),
    y: Math.min(view.height - EDGE_MARGIN, Math.max(EDGE_MARGIN, y)),
  });
  const handle = (u: number, v: number) => within(toScreen(pointInBox(reachable, u, v), view));
  // Por debajo de la caja, para no tapar los textos que suelen ir arriba; si no cabe, dentro.
  const spinAt = within(
    toScreen(pointInBox(reachable, 0, 0.5 + ROTATE_DISTANCE / view.scale / reachable.height), view),
  );

  return (
    <>
      <button
        ref={body}
        type="button"
        data-canvas-box
        aria-label={t.canvas.box(title)}
        className="absolute cursor-move"
        style={reachStyle(layer, view)}
        onKeyDown={(event) => {
          if (nudgeLayer(session, layer, event)) event.preventDefault();
        }}
        onKeyUp={session.closeGesture}
        onBlur={session.closeGesture}
        onClick={(event) => {
          // Con el puntero, tocar ya tiene su significado. Desde el teclado, abre el texto.
          if (event.detail === 0 && clip.kind === 'text') onEdit();
        }}
      />
      {CORNERS.map(({ u, v, cursor }) => {
        const { x, y } = handle(u, v);
        return (
          <Handle
            key={`${u}${v}`}
            name="corner"
            x={x}
            y={y}
            cursor={resizeCursor(cursor + layer.box.rotation)}
            onPointerDown={(event) => grab('corner', event)}
          >
            <span className="size-3 rounded-full border border-well bg-edge pointer-coarse:size-4" />
          </Handle>
        );
      })}
      <Handle
        name="rotate"
        x={spinAt.x}
        y={spinAt.y}
        cursor="grab"
        onPointerDown={(event) => grab('rotate', event)}
      >
        <span className="grid size-6 place-items-center rounded-full border border-edge bg-well text-edge">
          <RotateCw className="size-3.5" aria-hidden="true" />
        </span>
      </Handle>
    </>
  );
}

interface HandleProps {
  name: string;
  x: number;
  y: number;
  cursor: string | undefined;
  onPointerDown: (event: PointerEvent) => void;
  children: ReactNode;
}

/**
 * Solo para el puntero: con teclado, escalar y girar se hace en el inspector, que admite valores
 * exactos. Por eso no es un control accesible, sino parte de la imagen.
 */
function Handle({ name, x, y, cursor, onPointerDown, children }: HandleProps) {
  return (
    <div
      aria-hidden="true"
      data-handle={name}
      className="absolute grid size-6 -translate-1/2 place-items-center pointer-coarse:size-10"
      style={{ left: x, top: y, cursor }}
      onPointerDown={onPointerDown}
    >
      {children}
    </div>
  );
}
