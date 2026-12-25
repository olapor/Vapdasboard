const DRAG_THRESHOLD = 4;
const EDGE = 48;
const MAX_SPEED = 18;

interface PointerPosition {
  clientX: number;
  clientY: number;
  /** Recorrido desde el inicio, contando lo que se haya desplazado la timeline. */
  dx: number;
  dy: number;
}

interface TrackPointerOptions {
  scroller: HTMLElement;
  onMove: (position: PointerPosition) => void;
  /** `false` si se cancela con Escape o el sistema interrumpe el gesto. */
  onEnd: (committed: boolean) => void;
  /** Avisa desde el primer instante, sin esperar a que haya movimiento. */
  immediate?: boolean;
}

/** Sigue un arrastre dentro de la timeline y la desplaza al acercarse a un borde lateral. */
export function trackPointer(
  start: PointerEvent,
  { scroller, onMove, onEnd, immediate = false }: TrackPointerOptions,
): void {
  const { pointerId, clientX: startX, clientY: startY } = start;
  const { scrollLeft, scrollTop } = scroller;
  const abort = new AbortController();
  const { signal } = abort;
  let last = start;
  let active = false;
  let frame = 0;

  const notify = () =>
    onMove({
      clientX: last.clientX,
      clientY: last.clientY,
      dx: last.clientX - startX + scroller.scrollLeft - scrollLeft,
      dy: last.clientY - startY + scroller.scrollTop - scrollTop,
    });

  const autoScroll = () => {
    frame = requestAnimationFrame(autoScroll);
    const { left, right } = scroller.getBoundingClientRect();
    const beyondLeft = Math.min(0, last.clientX - (left + EDGE));
    const beyondRight = Math.max(0, last.clientX - (right - EDGE));
    const speed = ((beyondLeft + beyondRight) / EDGE) * MAX_SPEED;
    if (speed === 0) return;
    const before = scroller.scrollLeft;
    scroller.scrollLeft += Math.max(-MAX_SPEED, Math.min(MAX_SPEED, speed));
    if (scroller.scrollLeft !== before) notify();
  };

  const activate = () => {
    active = true;
    // La captura va en el contenedor: el clip puede cambiar de pista, y con ello de elemento.
    scroller.setPointerCapture(pointerId);
    frame = requestAnimationFrame(autoScroll);
  };

  const finish = (committed: boolean) => {
    abort.abort();
    cancelAnimationFrame(frame);
    if (active) onEnd(committed);
  };

  const onPointer = (type: string, listener: (event: PointerEvent) => void) =>
    window.addEventListener(
      type,
      (event) => {
        if ((event as PointerEvent).pointerId === pointerId) listener(event as PointerEvent);
      },
      { signal },
    );

  onPointer('pointermove', (event) => {
    last = event;
    if (!active) {
      if (Math.hypot(event.clientX - startX, event.clientY - startY) < DRAG_THRESHOLD) return;
      activate();
    }
    notify();
  });
  onPointer('pointerup', () => finish(true));
  onPointer('pointercancel', () => finish(false));
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || !active) return;
      event.preventDefault();
      event.stopPropagation();
      finish(false);
    },
    { signal, capture: true },
  );

  if (immediate) {
    activate();
    notify();
  }
}
