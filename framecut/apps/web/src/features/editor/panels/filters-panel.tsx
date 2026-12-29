import { currentFilter, FILTER_NAMES } from '@framecut/core';
import { useMessages } from '@/i18n';
import { loadFilterPictures } from '../library/look-pictures';
import { LibraryTile, TILE_GRID } from '../library/library-tile';
import { PanelBody } from '../library/panel-body';
import { TargetNote } from '../library/target-note';
import { applyFilter } from '../library/targets';
import { useLookTargets } from '../library/use-target';
import { useLoaded } from '../media/use-loaded';
import { useSession } from '../session/session-context';
import { LutControls } from './lut-controls';
import { PanelFrame } from './panel-frame';
import type { PanelProps } from './panel-frame';

export function FiltersPanel(props: PanelProps) {
  const t = useMessages();
  const session = useSession();
  const { clips, picture } = useLookTargets();
  const pictures = useLoaded(loadFilterPictures, picture);
  const ids = clips.map(({ id }) => id);
  return (
    <PanelFrame id="filters" title={t.library.titles.filters} {...props}>
      <PanelBody hint={<TargetNote clips={clips} />}>
        <LutControls clips={clips} />
        <ul aria-label={t.library.titles.filters} className={TILE_GRID}>
          {[null, ...FILTER_NAMES].map((filter) => {
            const image = filter ? pictures?.[filter] : picture;
            return (
              <LibraryTile
                key={filter ?? 'none'}
                name={t.clip.filters[filter ?? 'none']}
                pressed={clips.length > 0 && clips.every((clip) => currentFilter(clip) === filter)}
                disabled={clips.length === 0}
                onPick={() => applyFilter(session, ids, filter)}
                onDropAt={({ clipId }) => {
                  if (clipId) applyFilter(session, [clipId], filter);
                }}
              >
                {image && (
                  // Una imagen generada aquí mismo: Next no tiene nada que optimizar.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={image} alt="" className="size-full object-cover" draggable={false} />
                )}
              </LibraryTile>
            );
          })}
        </ul>
      </PanelBody>
    </PanelFrame>
  );
}
