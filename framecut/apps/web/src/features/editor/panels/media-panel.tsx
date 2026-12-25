import { PanelFrame } from './panel-frame';
import type { PanelProps } from './panel-frame';

export function MediaPanel(props: PanelProps) {
  return (
    <PanelFrame id="media" title="Medios" {...props}>
      <div className="flex min-h-0 grow flex-col justify-center gap-1 overflow-y-auto p-6 text-center text-balance">
        <p className="font-medium">Este proyecto no tiene medios</p>
        <p className="text-muted">Esta versión todavía no permite importar archivos.</p>
      </div>
    </PanelFrame>
  );
}
