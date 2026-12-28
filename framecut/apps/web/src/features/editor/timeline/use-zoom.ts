import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { useEditor, useSession } from '../session/session-context';
import { timeToX, xToTime } from './geometry';

/**
 * Mantiene quieto un punto al cambiar de escala: el que hay bajo el cursor o los dedos y, si no, el
 * cabezal o el centro. Atiende también al gesto de pellizcar y a Ctrl con la rueda.
 */
export function useZoom(ref: RefObject<HTMLDivElement | null>, headerWidth: number): void {
  const session = useSession();
  const zoom = useEditor((state) => state.zoom);
  const previous = useRef(zoom);
  const anchor = useRef<number | null>(null);

  useLayoutEffect(() => {
    const scroller = ref.current;
    const before = previous.current;
    previous.current = zoom;
    if (!scroller || before === zoom) return;
    const width = scroller.clientWidth - headerWidth;
    const playheadX = timeToX(session.store.getState().playhead, before) - scroller.scrollLeft;
    const fallback = playheadX >= 0 && playheadX <= width ? playheadX : width / 2;
    const x = anchor.current ?? fallback;
    anchor.current = null;
    scroller.scrollLeft = timeToX(xToTime(scroller.scrollLeft + x, before), zoom) - x;
  }, [ref, session, zoom, headerWidth]);

  const zoomAt = useEffectEvent((clientX: number, factor: number) => {
    const scroller = ref.current;
    if (!scroller) return;
    const before = session.store.getState().zoom;
    anchor.current = Math.max(0, clientX - scroller.getBoundingClientRect().left - headerWidth);
    session.setZoom(before * factor);
    if (session.store.getState().zoom === before) anchor.current = null;
  });

  useEffect(() => {
    const scroller = ref.current;
    if (!scroller) return;
    let distance = 0;
    const spread = ({ touches: [a, b] }: TouchEvent) =>
      a && b
        ? { size: Math.abs(a.clientX - b.clientX), center: (a.clientX + b.clientX) / 2 }
        : null;

    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault(); // Si no, el navegador ampliaría la página.
      zoomAt(event.clientX, Math.exp(-event.deltaY * 0.004));
    };
    const onTouchStart = (event: TouchEvent) => {
      distance = spread(event)?.size ?? 0;
    };
    const onTouchMove = (event: TouchEvent) => {
      const fingers = spread(event);
      if (!fingers) return;
      event.preventDefault();
      if (distance > 20 && fingers.size > 20) zoomAt(fingers.center, fingers.size / distance);
      distance = fingers.size;
    };
    scroller.addEventListener('wheel', onWheel, { passive: false });
    scroller.addEventListener('touchstart', onTouchStart, { passive: true });
    scroller.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      scroller.removeEventListener('wheel', onWheel);
      scroller.removeEventListener('touchstart', onTouchStart);
      scroller.removeEventListener('touchmove', onTouchMove);
    };
  }, [ref]);
}
