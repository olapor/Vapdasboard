import { useMessages } from '@/i18n';
import { PanelFrame } from './panel-frame';
import type { PanelProps } from './panel-frame';

export function MediaPanel(props: PanelProps) {
  const t = useMessages();
  return (
    <PanelFrame id="media" title={t.media.title} {...props}>
      <div className="flex min-h-0 grow flex-col justify-center gap-1 overflow-y-auto p-6 text-center text-balance">
        <p className="font-medium">{t.media.empty}</p>
        <p className="text-muted">{t.media.unavailable}</p>
      </div>
    </PanelFrame>
  );
}
