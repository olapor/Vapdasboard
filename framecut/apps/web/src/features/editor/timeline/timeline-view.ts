import { createContext, use, useEffect, useState } from 'react';
import type { RefObject } from 'react';

const BLOCK = 256;

/** Tramo visible de las pistas, en píxeles desde su inicio. */
export interface VisibleRange {
  from: number;
  to: number;
}

interface TimelineView {
  scrollerRef: RefObject<HTMLDivElement | null>;
  /** Ancho de la columna de cabeceras, que tapa el inicio del contenedor. */
  headerWidth: number;
  visible: VisibleRange;
}

export const TimelineViewContext = createContext<TimelineView | null>(null);

export function useTimelineView(): TimelineView {
  const view = use(TimelineViewContext);
  if (!view) throw new Error('useTimelineView fuera de la timeline');
  return view;
}

/**
 * Mide el contenedor. El tramo visible avanza por bloques: así, desplazarse no repinta la timeline
 * en cada píxel.
 */
export function useScrollerMetrics(ref: RefObject<HTMLDivElement | null>, headerWidth: number) {
  const [metrics, setMetrics] = useState({ width: 0, from: 0, to: 0 });
  useEffect(() => {
    const scroller = ref.current;
    if (!scroller) return;
    const measure = () => {
      const width = Math.max(0, scroller.clientWidth - headerWidth);
      const from = Math.floor(scroller.scrollLeft / BLOCK) * BLOCK;
      const to = Math.ceil((scroller.scrollLeft + width) / BLOCK) * BLOCK;
      setMetrics((current) =>
        current.width === width && current.from === from && current.to === to
          ? current
          : { width, from, to },
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    scroller.addEventListener('scroll', measure, { passive: true });
    return () => {
      observer.disconnect();
      scroller.removeEventListener('scroll', measure);
    };
  }, [ref, headerWidth]);
  return metrics;
}
