import { useId } from 'react';
import type { ReactNode } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';

const GROUPS = ['text', 'basic', 'color', 'effects', 'animation', 'audio', 'speed', 'all'] as const;

type GroupId = (typeof GROUPS)[number];

/**
 * Lo elegido para cada tipo de clip, que se distingue por su primer grupo. Se recuerda entre sesiones:
 * quien prefiera verlo todo junto solo lo elige una vez.
 */
const useChosen = create<Partial<Record<GroupId, GroupId>>>()(
  persist((): Partial<Record<GroupId, GroupId>> => ({}), { name: 'framecut-inspector' }),
);

/** Una tarea cada vez, con la opción de verlas todas. Solo aparecen las que sirven para ese clip. */
export function InspectorTabs({
  groups,
}: {
  groups: Partial<Record<Exclude<GroupId, 'all'>, ReactNode>>;
}) {
  const t = useMessages();
  const name = useId();
  const available = GROUPS.filter((id) => id === 'all' || groups[id]);
  const [first = 'all'] = available;
  const chosen = useChosen((state) => state[first]);
  const group = chosen && available.includes(chosen) ? chosen : first;
  return (
    <>
      <div role="radiogroup" aria-label={t.clip.groups} className="mb-4 flex flex-wrap gap-1.5">
        {available.map((id) => {
          return (
            <label
              key={id}
              className={cx(
                'flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-edge pointer-coarse:h-11 pointer-coarse:px-4',
                id === group
                  ? 'bg-ink text-well'
                  : 'bg-raised text-muted hover:bg-hover hover:text-ink',
              )}
            >
              <input
                type="radio"
                name={name}
                value={id}
                checked={id === group}
                onChange={() => useChosen.setState({ [first]: id })}
                className="sr-only"
              />
              {t.clip.group[id]}
            </label>
          );
        })}
      </div>
      {available.map((id) =>
        id !== 'all' && (group === 'all' || group === id) ? (
          <div key={id} className="contents">
            {groups[id]}
          </div>
        ) : null,
      )}
    </>
  );
}
