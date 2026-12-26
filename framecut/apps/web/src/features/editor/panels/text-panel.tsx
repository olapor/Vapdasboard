import { useMessages } from '@/i18n';
import { PanelBody } from '../library/panel-body';
import { TitleGallery } from '../titles/title-gallery';
import { PanelFrame } from './panel-frame';
import type { PanelProps } from './panel-frame';

export function TextPanel(props: PanelProps) {
  const t = useMessages();
  return (
    <PanelFrame id="text" title={t.library.titles.text} {...props}>
      <PanelBody hint={t.library.textHint}>
        <TitleGallery />
      </PanelBody>
    </PanelFrame>
  );
}
