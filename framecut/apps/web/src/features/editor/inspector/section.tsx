import { useId } from 'react';
import type { ReactNode } from 'react';
import { ChevronDown, RotateCcw } from 'lucide-react';
import { create } from 'zustand';
import { useMessages } from '@/i18n';
import type { Messages } from '@/i18n/es';
import { cx } from '@/ui/cx';
import { IconButton } from '@/ui/icon-button';

export type SectionId = keyof Messages['clip']['sections'];

/** Secciones plegadas. Se recuerda al pasar de un clip a otro. */
const useCollapsed = create<Partial<Record<SectionId, boolean>>>()(() => ({
  // Lo que se usa de vez en cuando empieza plegado: si no, el panel sería interminable.
  chroma: true,
  curves: true,
  framing: true,
  highlight: true,
}));

interface SectionProps {
  id: SectionId;
  locked: boolean;
  children: ReactNode;
  /** Ausente si ya está en sus valores de partida. */
  onReset?: (() => void) | undefined;
}

export function Section({ id, locked, children, onReset }: SectionProps) {
  const t = useMessages();
  const collapsed = useCollapsed((state) => state[id] ?? false);
  const bodyId = useId();
  const title = t.clip.sections[id];
  const canReset = !!onReset && !locked;
  return (
    <section aria-label={title} className="-mx-3 border-t border-line px-3">
      <div className="flex items-center justify-between py-1">
        <h4 className="grow">
          <button
            type="button"
            aria-expanded={!collapsed}
            aria-controls={bodyId}
            onClick={() => useCollapsed.setState({ [id]: !collapsed })}
            className="-ml-1 flex min-h-8 w-full items-center gap-1.5 rounded-ctl px-1 font-semibold pointer-coarse:min-h-11"
          >
            <ChevronDown
              className={cx('size-4 text-muted transition-transform', collapsed && '-rotate-90')}
              aria-hidden="true"
            />
            {title}
          </button>
        </h4>
        <IconButton
          label={t.clip.resets[id]}
          aria-disabled={!canReset}
          onClick={() => canReset && onReset()}
          className="-mr-1.5"
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
        </IconButton>
      </div>
      <fieldset
        id={bodyId}
        hidden={collapsed}
        disabled={locked}
        className={cx('min-w-0 flex-col gap-3 pb-4 disabled:opacity-50', !collapsed && 'flex')}
      >
        {children}
      </fieldset>
    </section>
  );
}
