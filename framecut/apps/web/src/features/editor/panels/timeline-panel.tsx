import { useLayoutEffect, useRef } from 'react';
import { projectDuration } from '@framecut/core';
import { useMessages } from '@/i18n';
import { useMediaQuery } from '@/ui/use-media-query';
import { useEditor, useSession, useVisibleDocument } from '../session/session-context';
import { timeToX } from '../timeline/geometry';
import { Playhead } from '../timeline/playhead';
import { Ruler } from '../timeline/ruler';
import { TimelineViewContext, useScrollerMetrics } from '../timeline/timeline-view';
import { TimelineToolbar } from '../timeline/toolbar';
import { TrackRow } from '../timeline/track-row';
import { useAssetDrop } from '../timeline/use-asset-drop';
import { useZoom } from '../timeline/use-zoom';
import { PanelFrame } from './panel-frame';
import type { PanelProps } from './panel-frame';

export function TimelinePanel(props: PanelProps) {
  const t = useMessages();
  const session = useSession();
  const wide = useMediaQuery('(min-width: 640px)');
  const headerWidth = wide ? 128 : 92;
  const scrollerRef = useRef<HTMLDivElement>(null);
  const { width, from, to } = useScrollerMetrics(scrollerRef, headerWidth);
  useZoom(scrollerRef, headerWidth);
  const drop = useAssetDrop(headerWidth);

  useLayoutEffect(() => {
    const { left, top } = session.timelineScroll;
    scrollerRef.current?.scrollTo({ left, top, behavior: 'instant' });
  }, [session]);

  const tracks = useVisibleDocument((document) => document.tracks);
  const frameRate = useVisibleDocument((document) => document.settings.frameRate);
  const zoom = useEditor((state) => state.zoom);
  const empty = tracks.every((track) => track.clips.length === 0);
  // Media ventana libre detrás del último clip, para poder soltar y alargar sin estorbos.
  const contentWidth = Math.max(width, timeToX(projectDuration({ tracks }), zoom) + width / 2);

  return (
    <PanelFrame id="timeline" title={t.timeline.title} {...props} titleHidden>
      <TimelineToolbar viewportWidth={width} />
      <TimelineViewContext value={{ scrollerRef, headerWidth, visible: { from, to } }}>
        <div
          ref={scrollerRef}
          {...drop}
          onScroll={({ currentTarget }) => {
            session.rememberScroll(currentTarget.scrollLeft, currentTarget.scrollTop);
          }}
          // Si no, el navegador podría arrastrar texto seleccionado y cancelar el gesto propio.
          onDragStart={(event) => event.preventDefault()}
          onPointerDown={(event) => {
            const onClip = (event.target as Element).closest(
              '[data-clip-id], button, [data-ruler]',
            );
            if (event.button === 0 && !onClip) session.select(null);
          }}
          className="relative min-h-0 grow overflow-auto overscroll-contain select-none"
        >
          <div className="relative min-h-full" style={{ width: headerWidth + contentWidth }}>
            <div className="sticky top-0 z-15 flex h-6">
              <div
                className="sticky left-0 z-20 shrink-0 border-r border-well bg-panel"
                style={{ width: headerWidth }}
              />
              <Ruler />
            </div>
            <Playhead />
            <ul aria-label={t.timeline.tracks} className="flex flex-col gap-px">
              {/* El documento guarda las pistas de abajo arriba; se muestran de arriba abajo. */}
              {tracks.toReversed().map((track) => (
                <TrackRow key={track.id} track={track} frameRate={frameRate} />
              ))}
            </ul>
            {empty && (
              <p
                className="sticky left-0 p-4 text-center text-balance text-muted"
                style={{ width: headerWidth + width }}
              >
                {t.timeline.empty}
              </p>
            )}
          </div>
        </div>
      </TimelineViewContext>
    </PanelFrame>
  );
}
