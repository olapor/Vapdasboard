import { useId } from 'react';
import type { ReactNode } from 'react';
import {
  Gauge,
  LayoutList,
  Palette,
  SlidersHorizontal,
  Sparkles,
  Type,
  Volume2,
  Wand,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';

const ICONS = {
  text: Type,
  basic: SlidersHorizontal,
  color: Palette,
  effects: Sparkles,
  animation: Wand,
  audio: Volume2,
  speed: Gauge,
  all: LayoutList,
} satisfies Record<string, LucideIcon>;

type GroupId = keyof typeof ICONS;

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
  const available = (Object.keys(ICONS) as GroupId[]).filter((id) => id === 'all' || groups[id]);
  const [first = 'all'] = available;
  const chosen = useChosen((state) => state[first]);
  const group = chosen && available.includes(chosen) ? chosen : first;
  return (
    <>
      <div
        role="radiogroup"
        aria-label={t.clip.groups}
        className={cx(
          'mb-3 grid rounded-ctl bg-well p-1',
          available.length === 6 ? 'grid-cols-3 gap-1' : 'auto-cols-fr grid-flow-col',
        )}
      >
        {available.map((id) => {
          const Icon = ICONS[id];
          return (
            <label
              key={id}
              className={cx(
                'has-focus-visible:outline-focus flex min-h-12 cursor-pointer flex-col items-center justify-center gap-1 rounded-ctl text-xs font-medium has-focus-visible:outline-2',
                id === group ? 'bg-hover text-edge' : 'text-muted hover:text-ink',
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
              <Icon className="size-4" aria-hidden="true" />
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
