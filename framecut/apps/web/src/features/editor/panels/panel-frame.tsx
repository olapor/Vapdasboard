import type { ReactNode, Ref } from 'react';
import { cx } from '@/ui/cx';

export interface PanelProps {
  /** En pantallas pequeñas la pestaña ya nombra el panel. */
  titleHidden?: boolean;
}

interface PanelFrameProps extends PanelProps {
  id:
    | 'media'
    | 'audio'
    | 'text'
    | 'elements'
    | 'effects'
    | 'transitions'
    | 'filters'
    | 'captions'
    | 'monitor'
    | 'inspector'
    | 'timeline';
  title: string;
  children: ReactNode;
  className?: string | undefined;
  ref?: Ref<HTMLElement>;
}

/** Marco común. `data-editor-panel` y `tabIndex` permiten recorrer los paneles con F6. */
export function PanelFrame({ id, title, titleHidden, children, className, ref }: PanelFrameProps) {
  return (
    <section
      data-editor-panel={id}
      aria-label={title}
      tabIndex={-1}
      ref={ref}
      className={cx(
        'flex h-full min-h-0 flex-col overflow-hidden rounded-box bg-panel focus:-outline-offset-2',
        className,
      )}
    >
      <h2
        className={cx(
          'shrink-0 px-4 pt-3 pb-1 font-wide text-lg pointer-coarse:pt-4',
          titleHidden && 'sr-only',
        )}
      >
        {title}
      </h2>
      {children}
    </section>
  );
}
