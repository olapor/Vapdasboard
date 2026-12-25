import { FrameShape } from '@/features/projects/frame-shape';
import { formatFrameRate } from '@/features/projects/formats';
import { useLocale, useMessages } from '@/i18n';
import { useDocument } from '../session/session-context';
import { PanelFrame } from './panel-frame';

export function MonitorPanel() {
  const locale = useLocale();
  const t = useMessages();
  const { width, height, frameRate, background } = useDocument((document) => document.settings);
  return (
    <PanelFrame id="monitor" title={t.monitor.title} titleHidden>
      <div
        role="img"
        aria-label={t.monitor.emptyFrame(width, height, background)}
        className="min-h-0 grow p-3 sm:p-5"
      >
        <FrameShape
          width={width}
          height={height}
          background={background}
          className="h-full w-full"
        />
      </div>
      <p className="flex shrink-0 justify-between px-3 pb-2.5 text-xs font-medium text-edge tabular-nums">
        <span>
          {width} × {height}
        </span>
        <span>{formatFrameRate(frameRate, locale)}</span>
      </p>
    </PanelFrame>
  );
}
