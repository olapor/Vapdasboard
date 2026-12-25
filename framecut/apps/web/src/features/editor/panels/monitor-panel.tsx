import { FrameShape } from '@/features/projects/frame-shape';
import { formatFrameRate } from '@/features/projects/formats';
import { useDocument } from '../session/session-context';
import { PanelFrame } from './panel-frame';

export function MonitorPanel() {
  const { width, height, frameRate, background } = useDocument((document) => document.settings);
  return (
    <PanelFrame id="monitor" title="Monitor" titleHidden>
      <div
        role="img"
        aria-label={`Fotograma vacío de ${width} por ${height} píxeles, con fondo ${background}`}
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
        <span>{formatFrameRate(frameRate)}</span>
      </p>
    </PanelFrame>
  );
}
