import { useRef } from 'react';
import { Circle, Clapperboard, Plus } from '@/ui/icons';
import { useStore } from 'zustand';
import { useLocale, useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { cx } from '@/ui/cx';
import { SubtitleNotice } from '../captions/subtitle-notice';
import { addFiles, SUBTITLE_TYPES } from '../media/add-files';
import { filterAssets, usedAssets } from '../media/library';
import { LibraryToolbar } from '../media/library-toolbar';
import { AssetTile } from '../media/asset-tile';
import { SlotsCard } from '../media/slots-card';
import { ImportStatus } from '../media/import-status';
import { useDocument, useSession } from '../session/session-context';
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
  const locale = useLocale();
  const view = useStore(session.library);
  const tracks = useDocument((document) => document.tracks);
  const used = usedAssets(tracks);
  const list = Object.values(assets);
  const visible = filterAssets(list, view, used, locale);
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
        <Circle className="size-3.5 text-edge" weight="fill" aria-hidden="true" />
        {t.record.action}
      </Button>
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
          'flex min-h-0 grow flex-col gap-3 overflow-y-auto px-4 pt-2 pb-4',
          dragging && 'bg-raised outline-2 -outline-offset-2 outline-edge',
        )}
      >
        {dragging ? (
          <p className="m-auto text-center font-medium text-balance">{t.media.dropHint}</p>
        ) : empty ? (
          <div className="flex min-h-full flex-col items-center justify-center gap-4 rounded-box border-2 border-dashed border-line p-5 text-center text-balance">
            <Clapperboard
              className="size-12 text-track-video"
              weight="duotone"
              aria-hidden="true"
            />
            <div>
              <p className="text-base font-semibold">{t.media.empty}</p>
              <p className="mt-1 text-muted">{t.media.emptyHint}</p>
            </div>
            {addButtons}
            <SubtitleNotice />
          </div>
        ) : (
          <>
            <SlotsCard />
            {addButtons}
            <SubtitleNotice />
            {entries.length > 0 && (
              <ul className="flex shrink-0 flex-col gap-2">
                {entries.map((entry) => (
                  <ImportStatus key={entry.id} entry={entry} />
                ))}
              </ul>
            )}
            {list.length > 0 && <LibraryToolbar />}
            {list.length > 0 && visible.length === 0 && (
              <p role="status" className="p-3 text-center text-muted">
                {t.media.noMatches}
              </p>
            )}
            {visible.length > 0 && (
              <ul
                aria-label={t.media.list}
                className="grid grid-cols-[repeat(auto-fill,minmax(6.25rem,1fr))] gap-2.5"
              >
                {visible.map((asset) => (
                  <AssetTile key={asset.id} asset={asset} used={used.has(asset.id)} />
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </PanelFrame>
  );
}
