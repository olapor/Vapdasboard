import { ListFilter, Search, X } from 'lucide-react';
import { useStore } from 'zustand';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';
import { IconButton, iconButtonClass } from '@/ui/icon-button';
import {
  Menu,
  MenuContent,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from '@/ui/menu';
import { useSession } from '../session/session-context';
import { ALL_ASSETS, LIBRARY_FILTERS, LIBRARY_SORTS } from './library';
import type { LibraryFilter, LibrarySort } from './library';

export function LibraryToolbar() {
  const t = useMessages();
  const { library } = useSession();
  const { query, filter, sort } = useStore(library);
  const arranged = filter !== ALL_ASSETS.filter || sort !== ALL_ASSETS.sort;
  return (
    <div className="flex shrink-0 items-center gap-1">
      <div className="relative min-w-0 grow">
        <Search
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
        <input
          type="text"
          role="searchbox"
          aria-label={t.media.search}
          placeholder={t.media.search}
          autoComplete="off"
          className="field px-9 placeholder:text-muted"
          value={query}
          onChange={(event) => library.setState({ query: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === 'Escape') library.setState({ query: '' });
          }}
        />
        {query !== '' && (
          <IconButton
            label={t.media.clearSearch}
            className="absolute top-1/2 right-0.5 -translate-y-1/2"
            onClick={() => library.setState({ query: '' })}
          >
            <X className="size-4" aria-hidden="true" />
          </IconButton>
        )}
      </div>
      <Menu>
        <MenuTrigger
          aria-label={
            filter === 'all' ? t.media.arrange : `${t.media.arrange}: ${t.media.filters[filter]}`
          }
          className={cx(iconButtonClass, arranged && 'text-edge')}
        >
          <ListFilter className="size-4" aria-hidden="true" />
        </MenuTrigger>
        <MenuContent>
          <MenuLabel>{t.media.filter}</MenuLabel>
          <MenuRadioGroup
            value={filter}
            onValueChange={(value) => library.setState({ filter: value as LibraryFilter })}
          >
            {LIBRARY_FILTERS.map((id) => (
              <MenuRadioItem key={id} value={id}>
                {t.media.filters[id]}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
          <MenuSeparator />
          <MenuLabel>{t.media.sort}</MenuLabel>
          <MenuRadioGroup
            value={sort}
            onValueChange={(value) => library.setState({ sort: value as LibrarySort })}
          >
            {LIBRARY_SORTS.map((id) => (
              <MenuRadioItem key={id} value={id}>
                {t.media.sorts[id]}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuContent>
      </Menu>
    </div>
  );
}
