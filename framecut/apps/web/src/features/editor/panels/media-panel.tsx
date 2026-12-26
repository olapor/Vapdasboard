import { useRef } from 'react';
import { Circle, Plus, Type } from 'lucide-react';
import { useStore } from 'zustand';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { cx } from '@/ui/cx';
import { Menu, MenuContent, MenuTrigger } from '@/ui/menu';
import { SubtitleNotice } from '../captions/subtitle-notice';
import { addFiles, SUBTITLE_TYPES } from '../media/add-files';
import { AssetTile } from '../media/asset-tile';
import { ImportStatus } from '../media/import-status';
import { useDocument, useSession } from '../session/session-context';
import { AddTextItems } from '../timeline/add-text-items';
import { TitleGallery } from '../titles/title-gallery';
import { PanelFrame } from './panel-frame';
import type { PanelProps } from './panel-frame';

const ACCEPT = `video/*,audio/*,image/*,.mkv,.mov,.m4a,.flac,${SUBTITLE_TYPES}`;

interface MediaPanelProps extends PanelProps {
  dragging: boolean;
}

export function MediaPanel({ dragging, ...props }: MediaPanelProps) {
  const session = useSession();
  const { importer } = session;
  const t = useMessages();
  const input = useRef<HTMLInputElement>(null);
  const assets = useDocument((document) => document.assets);
  const entries = useStore(importer.store, (state) => state.entries);
  const list = Object.values(assets);
  const empty = list.length === 0 && entries.length === 0;

  const addButtons = (
    <div className="flex shrink-0 flex-wrap gap-2">
      <Button variant={empty ? 'primary' : 'secondary'} onClick={() => input.current?.click()}>
        <Plus className="size-4" aria-hidden="true" /> {t.media.import}
      </Button>
      <Button
        variant="secondary"
        onClick={() => {
          session.playback.pause();
          session.recorder.show();
        }}
      >
        <Circle className="size-3.5 fill-danger text-danger" aria-hidden="true" />
        {t.record.action}
      </Button>
      <Menu>
        <MenuTrigger asChild>
          <Button variant="secondary">
            <Type className="size-4" aria-hidden="true" /> {t.text.add}
          </Button>
        </MenuTrigger>
        <MenuContent align="start">
          <AddTextItems />
        </MenuContent>
      </Menu>
      <TitleGallery />
    </div>
  );

  return (
    <PanelFrame id="media" title={t.media.title} {...props}>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={ACCEPT}
        onChange={(event) => {
          addFiles(session, event.target.files ?? []);
          event.target.value = ''; // Permite volver a elegir el mismo archivo.
        }}
      />
      <div
        className={cx(
          'flex min-h-0 grow flex-col gap-3 overflow-y-auto p-3',
          dragging && 'bg-raised outline-2 -outline-offset-2 outline-edge',
        )}
      >
        {dragging ? (
          <p className="m-auto text-center font-medium text-balance">{t.media.dropHint}</p>
        ) : empty ? (
          <div className="m-auto flex flex-col items-center gap-3 p-3 text-center text-balance">
            <p className="font-medium">{t.media.empty}</p>
            <p className="text-muted">{t.media.emptyHint}</p>
            {addButtons}
            <SubtitleNotice />
          </div>
        ) : (
          <>
            {addButtons}
            <SubtitleNotice />
            {entries.length > 0 && (
              <ul className="flex shrink-0 flex-col gap-2">
                {entries.map((entry) => (
                  <ImportStatus key={entry.id} entry={entry} />
                ))}
              </ul>
            )}
            {list.length > 0 && (
              <ul
                aria-label={t.media.list}
                className="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-3"
              >
                {list.map((asset) => (
                  <AssetTile key={asset.id} asset={asset} />
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </PanelFrame>
  );
}
