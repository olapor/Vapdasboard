import { useRef } from 'react';
import { evaluate, formatTimecode } from '@framecut/core';
import { FrameShape } from '@/features/projects/frame-shape';
import { formatFrameRate } from '@/features/projects/formats';
import { useLocale, useMessages } from '@/i18n';
import { CanvasOverlay } from '../preview/canvas/canvas-overlay';
import { MonitorCanvas } from '../preview/monitor-canvas';
import { shownTime } from '../preview/monitor-frame';
import { FramingGuides } from '../preview/framing-guides';
import { MonitorMenu } from '../preview/monitor-menu';
import { MonitorNotice } from '../preview/monitor-notice';
import { MonitorTimecode, TransportControls } from '../preview/transport';
import { useExpanded } from '../preview/use-expanded';
import { useEditor, useVisibleDocument } from '../session/session-context';
import type { EditorState } from '../session/editor-session';
import { PanelFrame } from './panel-frame';

const isEmpty = ({ preview, edit, playhead }: EditorState) => {
  const document = preview ?? edit.document;
  return evaluate(document, shownTime(document, playhead)).layers.length === 0;
};

export function MonitorPanel() {
  const locale = useLocale();
  const t = useMessages();
  const { width, height, frameRate, background } = useVisibleDocument(
    (document) => document.settings,
  );
  const panel = useRef<HTMLElement>(null);
  const expanded = useExpanded(panel);
  const empty = useEditor(isEmpty);
  // Reproduciendo no se detalla el instante: cambiaría decenas de veces por segundo.
  const label = useEditor(({ playing, playhead }) =>
    playing ? t.monitor.playing : t.monitor.frame(formatTimecode(playhead, frameRate)),
  );
  return (
    <PanelFrame
      ref={panel}
      id="monitor"
      title={t.monitor.title}
      titleHidden
      className={expanded ? 'fixed inset-0 z-30 h-dvh' : undefined}
    >
      <div className="relative min-h-0 grow p-3 sm:px-5 sm:pt-5">
        <div
          role="img"
          aria-label={empty ? t.monitor.emptyFrame(width, height, background) : label}
          className="h-full w-full"
        >
          <FrameShape
            width={width}
            height={height}
            background={background}
            className="h-full w-full"
          >
            <MonitorCanvas />
          </FrameShape>
        </div>
        <CanvasOverlay>
          <FramingGuides />
        </CanvasOverlay>
        <MonitorNotice />
      </div>
      <div className="@container shrink-0 px-3 pb-2.5">
        <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 text-xs font-medium tabular-nums @xl:grid-cols-[1fr_auto_1fr]">
          <MonitorTimecode />
          <TransportControls className="order-last col-span-2 justify-self-center @xl:order-none @xl:col-span-1" />
          <div className="flex items-center justify-end gap-2">
            <p className="hidden gap-3 whitespace-nowrap text-muted @lg:flex">
              <span>
                {width} × {height}
              </span>
              <span>{formatFrameRate(frameRate, locale)}</span>
            </p>
            <MonitorMenu />
          </div>
        </div>
      </div>
    </PanelFrame>
  );
}
