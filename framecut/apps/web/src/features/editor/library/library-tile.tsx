import type { CSSProperties, ReactNode } from 'react';
import { cx } from '@/ui/cx';
import { useSession } from '../session/session-context';
import type { LibraryDrop } from '../session/editor-session';

interface LibraryTileProps {
  name: string;
  /** Lo que se dibuja dentro del recuadro. */
  children?: ReactNode;
  /** Estado de los que se ponen y se quitan. Los que añaden algo no lo tienen. */
  pressed?: boolean | undefined;
  disabled?: boolean;
  square?: boolean;
  onPick: () => void;
  /** Qué hacer al soltarlo sobre la timeline. Sin él, no se puede arrastrar. */
  onDropAt?: LibraryDrop;
  className?: string;
  style?: CSSProperties;
}

export const TILE_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(6.25rem,1fr))] gap-2.5';
/** Para dibujos sueltos, que se reconocen aunque sean pequeños. */
export const TILE_GRID_SMALL = 'grid grid-cols-[repeat(auto-fill,minmax(4.75rem,1fr))] gap-2.5';

/** Miniatura grande de un catálogo: se pulsa, o se arrastra hasta la timeline. */
export function LibraryTile({
  name,
  children,
  pressed,
  disabled = false,
  square = false,
  onPick,
  onDropAt,
  className,
  style,
}: LibraryTileProps) {
  const session = useSession();
  return (
    <li className="min-w-0">
      <button
        type="button"
        aria-pressed={pressed}
        aria-disabled={disabled}
        draggable={!!onDropAt && !disabled}
        onDragStart={(event) => {
          if (!onDropAt) return;
          event.dataTransfer.effectAllowed = 'copy';
          event.dataTransfer.setData('application/x-framecut-library', name);
          session.setLibraryDrop(onDropAt);
        }}
        onDragEnd={() => session.setLibraryDrop(null)}
        onClick={() => {
          if (!disabled) onPick();
        }}
        className="group block w-full text-left aria-disabled:cursor-default aria-disabled:opacity-60"
      >
        <span
          style={style}
          className={cx(
            'relative grid place-items-center overflow-hidden rounded-ctl bg-well outline-offset-1 transition-transform group-active:scale-95',
            square ? 'aspect-square' : 'aspect-video',
            pressed
              ? 'outline-2 outline-edge'
              : !disabled && 'group-hover:outline-2 group-hover:outline-ink',
            className,
          )}
        >
          {children}
        </span>
        <span className={cx('mt-1 block truncate text-xs', pressed && 'font-semibold text-edge')}>
          {name}
        </span>
      </button>
    </li>
  );
}
