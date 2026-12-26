import { currentFilter, FILTER_NAMES } from '@framecut/core';
import type { FilterName, MediaClip, Track } from '@framecut/core';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';
import { useLoaded } from '../media/use-loaded';
import { useSession } from '../session/session-context';
import { renderFilterThumbnails } from './filter-thumbnails';
import type { FilterThumbnails } from './filter-thumbnails';
import { Section } from './section';

/** Se conservan mientras dure la página: la dirección de cada miniatura es única. */
const cache = new Map<string, Promise<FilterThumbnails | undefined>>();

function loadThumbnails(url: string): Promise<FilterThumbnails | undefined> {
  if (url === '') return Promise.resolve(undefined);
  const existing = cache.get(url);
  if (existing) return existing;
  // Sin WebGL 2 los filtros se eligen por su nombre.
  const loading = renderFilterThumbnails(url).catch(() => undefined);
  cache.set(url, loading);
  return loading;
}

export function FiltersSection({ clip, track }: { clip: MediaClip; track: Track }) {
  const t = useMessages();
  const session = useSession();
  const thumbnail = useLoaded(session.media.thumbnail, clip.assetId);
  const original = thumbnail?.status === 'ok' ? (thumbnail.url ?? '') : '';
  const pictures = useLoaded(loadThumbnails, original);
  const current = currentFilter(clip);
  const apply = (filter: FilterName | null) =>
    session.execute({ type: 'clips.applyFilter', payload: { clipId: clip.id, filter } });

  return (
    <Section id="filters" locked={track.locked} onReset={current ? () => apply(null) : undefined}>
      <ul className="grid grid-cols-3 gap-2">
        {[null, ...FILTER_NAMES].map((filter) => {
          const picture = filter ? pictures?.[filter] : original;
          const selected = current === filter;
          return (
            <li key={filter ?? 'none'} className="min-w-0">
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => apply(filter)}
                className="group block w-full"
              >
                <span
                  className={cx(
                    'block aspect-video overflow-hidden rounded-ctl bg-well outline-offset-1',
                    selected
                      ? 'outline-2 outline-edge'
                      : 'group-hover:outline group-hover:outline-control',
                  )}
                >
                  {picture && (
                    // Una imagen generada aquí mismo: Next no tiene nada que optimizar.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={picture} alt="" className="size-full object-cover" />
                  )}
                </span>
                <span className={cx('mt-1 block truncate text-xs', !selected && 'text-muted')}>
                  {t.clip.filters[filter ?? 'none']}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
