import type { PointerEvent } from 'react';
import { FLICKS_PER_SECOND, formatTimecode } from '@framecut/core';
import { formatDuration } from '../media/format';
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
            className="absolute bottom-0 h-1/2 border-l border-control pl-1.5 text-[0.6875rem] leading-none"
            style={{ left: timeToX(time, zoom) }}
          >
            {time % FLICKS_PER_SECOND === 0
              ? time === 0
                ? '0:00'
                : formatDuration(time)
              : formatTimecode(time, frameRate)}
          </span>
        );
      })}
      {markers.map((time) => (
        <span
          key={`marker-${time}`}
          data-marker
          className="absolute top-1 size-2 -translate-x-1/2 rotate-45 rounded-[1px] bg-edge"
          style={{ left: timeToX(time, zoom) }}
        />
      ))}
    </div>
  );
}
