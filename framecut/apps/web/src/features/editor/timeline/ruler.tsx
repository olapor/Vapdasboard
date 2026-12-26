import type { PointerEvent } from 'react';
import { formatTimecode } from '@framecut/core';
import { useDocument, useEditor, useSession } from '../session/session-context';
import { timeToX, xToTime } from './geometry';
import { rulerStep } from './scale';
import { useTimelineView } from './timeline-view';
import { trackPointer } from './track-pointer';

/** Regla de tiempo. Arrastrar por ella mueve el cabezal; con teclado se usan las flechas. */
export function Ruler() {
  const session = useSession();
  const { scrollerRef, headerWidth, visible } = useTimelineView();
  const zoom = useEditor((state) => state.zoom);
  const frameRate = useDocument((document) => document.settings.frameRate);
  const markers = useDocument((document) => document.markers);
  const step = rulerStep(zoom, frameRate);
  const first = Math.floor(xToTime(visible.from, zoom) / step);
  const count = Math.ceil(xToTime(visible.to, zoom) / step) - first + 1;

  const onPointerDown = (event: PointerEvent) => {
    const scroller = scrollerRef.current;
    if (event.button !== 0 || !scroller) return;
    trackPointer(event.nativeEvent, {
      scroller,
      immediate: true,
      onMove: ({ clientX }) => {
        const x = clientX - scroller.getBoundingClientRect().left - headerWidth;
        session.seek(xToTime(x + scroller.scrollLeft, session.store.getState().zoom));
      },
      onEnd: () => undefined,
    });
  };

  return (
    <div
      data-ruler
      aria-hidden="true"
      onPointerDown={onPointerDown}
      className="relative h-full grow cursor-col-resize touch-none overflow-hidden bg-panel text-xs text-muted tabular-nums select-none"
    >
      {Array.from({ length: count }, (_, index) => {
        const time = (first + index) * step;
        return (
          <span
            key={time}
            className="absolute bottom-0 h-2/3 border-l border-control pl-1 leading-none"
            style={{ left: timeToX(time, zoom) }}
          >
            {formatTimecode(time, frameRate)}
          </span>
        );
      })}
      {markers.map((time) => (
        <span
          key={`marker-${time}`}
          data-marker
          className="absolute top-0 h-3.5 w-2.5 -translate-x-1/2 bg-edge [clip-path:polygon(0_0,100%_0,100%_60%,50%_100%,0_60%)]"
          style={{ left: timeToX(time, zoom) }}
        />
      ))}
    </div>
  );
}
