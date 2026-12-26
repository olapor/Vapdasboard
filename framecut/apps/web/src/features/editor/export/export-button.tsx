import { Check, Share, TriangleAlert } from 'lucide-react';
import { useStore } from 'zustand';
import { useLocale, useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { useSession } from '../session/session-context';
import { formatPercent } from './export-status';

/** Acción principal del editor. Mientras se exporta, dice por dónde va. */
export function ExportButton({ onClick }: { onClick: () => void }) {
  const t = useMessages();
  const locale = useLocale();
  const state = useStore(useSession().exporter.store);
  const percent =
    state.status === 'running' ? formatPercent(state.frames / state.total, locale) : '';
  const Icon = { idle: Share, running: undefined, done: Check, failed: TriangleAlert }[
    state.status
  ];
  const isGif = 'format' in state && state.format === 'gif';
  const text = isGif && state.status === 'done' ? t.export.gif.done : t.export.button[state.status];
  const label = percent ? `${text} ${percent}` : text;
  return (
    <>
      <Button
        aria-label={label}
        onClick={onClick}
        className="ml-1 gap-1.5 tabular-nums max-sm:min-w-11 max-sm:px-2.5"
      >
        {Icon && <Icon className="size-4" aria-hidden="true" />}
        <span className="max-sm:hidden">{text}</span>
        {percent}
      </Button>
      {/* Al terminar con el diálogo cerrado, alguien que no ve la pantalla también se entera. */}
      <span aria-live="polite" className="sr-only">
        {(state.status === 'done' || state.status === 'failed') && label}
      </span>
    </>
  );
}
