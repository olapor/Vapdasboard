import { cx } from '@/ui/cx';
import { useMessages } from '@/i18n';
import { FORMATS } from './formats';
import type { Format } from './formats';

const COLORS = {
  vertical: 'bg-edge text-on-edge',
  hd: 'bg-track-video text-[#04142e]',
  square: 'bg-track-audio text-[#032417]',
  portrait: 'bg-track-text text-on-text-clip',
} as const;

const ORDER = Object.keys(COLORS) as (keyof typeof COLORS)[];

interface QuickStartProps {
  disabled: boolean;
  onPick: (format: Format) => void;
}

/** Los formatos, dibujados a su proporción real y a la misma altura. Tocar uno ya abre el editor. */
export function QuickStart({ disabled, onPick }: QuickStartProps) {
  const t = useMessages().projects;
  return (
    <ul
      aria-label={t.quick}
      className="-mx-4 flex snap-x scroll-px-4 [scrollbar-width:none] gap-2.5 overflow-x-auto px-4 py-2 sm:mx-0 sm:gap-3.5 sm:px-0"
    >
      {ORDER.map((id) => {
        const format = FORMATS.find((item) => item.id === id);
        if (!format) return null;
        const [name, use] = t.quickNames[id];
        return (
          <li key={id} className="shrink-0 snap-start">
            <button
              type="button"
              disabled={disabled}
              onClick={() => onPick(format)}
              style={{ aspectRatio: `${format.width} / ${format.height}` }}
              className={cx(
                'group flex h-52 flex-col justify-between rounded-box p-3.5 text-left transition duration-200 hover:-translate-y-1.5 active:translate-y-0 active:scale-98 disabled:opacity-60 sm:h-64 sm:p-4',
                COLORS[id],
              )}
            >
              <span className="font-wide text-xl leading-none sm:text-2xl">{format.ratio}</span>
              <span>
                <span className="block text-base leading-tight font-bold">{name}</span>
                <span className="mt-1 block text-xs leading-snug font-medium">{use}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
