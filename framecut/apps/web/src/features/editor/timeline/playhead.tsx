import { useEffect, useRef } from 'react';
import { useEditor } from '../session/session-context';
import { timeToX } from './geometry';
import { useTimelineView } from './timeline-view';

const MARGIN = 24;

export function Playhead() {
  const { scrollerRef, headerWidth } = useTimelineView();
  const playhead = useEditor((state) => state.playhead);
  const zoom = useEditor((state) => state.zoom);
  const x = timeToX(playhead, zoom);

  const followed = useRef(playhead);

  // Al moverlo con el teclado o escribiendo, la timeline lo sigue. No al cambiar solo la escala.
  useEffect(() => {
    const scroller = scrollerRef.current;
    // Al volver a mostrar el panel se respeta por dónde iba.
    if (!scroller || followed.current === playhead) return;
    followed.current = playhead;
    const width = scroller.clientWidth - headerWidth;
    const { scrollLeft } = scroller;
    if (x < scrollLeft || x > scrollLeft + width) {
      scroller.scrollLeft = Math.max(0, x < scrollLeft ? x - width + MARGIN * 2 : x - MARGIN);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playhead]);

  return (
    <div
      data-playhead
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 z-15 w-px bg-edge"
      style={{ left: headerWidth + x }}
    >
      <span className="sticky top-0 -ml-1.5 block h-3 w-3.25 bg-edge [clip-path:polygon(0_0,100%_0,100%_60%,50%_100%,0_60%)]" />
    </div>
  );
}
