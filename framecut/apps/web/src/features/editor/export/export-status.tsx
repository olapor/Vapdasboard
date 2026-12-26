import { Check, Download, Share2 } from 'lucide-react';
import { useState } from 'react';
import { secondsToFlicks } from '@framecut/core';
import { useLocale, useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Progress } from '@/ui/progress';
import { formatBytes, formatDuration } from '../media/format';
import { useDocument, useSession } from '../session/session-context';
import type { ExportState } from './exporter';

type StateOf<S extends ExportState['status']> = Extract<ExportState, { status: S }>;

export const formatPercent = (value: number, locale: string) =>
  // Hacia abajo: con 99,6 % aún no ha terminado.
  new Intl.NumberFormat(locale, { style: 'percent' }).format(Math.floor(value * 100) / 100);

interface RunningProps {
  state: StateOf<'running'>;
  onHide: () => void;
}

export function ExportRunning({
  state: { format, frames, total, secondsLeft },
  onHide,
}: RunningProps) {
  const t = useMessages();
  const locale = useLocale();
  const { exporter } = useSession();
  const fraction = frames / total;
  const number = new Intl.NumberFormat(locale);
  const left =
    frames === total
      ? t.export.finishing
      : secondsLeft === undefined
        ? t.export.measuring
        : t.export.timeLeft(formatDuration(secondsToFlicks(secondsLeft)));
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="mb-2 flex items-baseline justify-between gap-4 tabular-nums">
          <span className="text-2xl font-semibold">{formatPercent(fraction, locale)}</span>
          <span className="text-muted">{left}</span>
        </p>
        <Progress
          label={t.export.progress}
          value={fraction}
          text={`${formatPercent(fraction, locale)}. ${left}`}
        />
        <p className="mt-2 text-xs text-muted tabular-nums">
          {t.export.frames(number.format(frames), number.format(total))}
        </p>
      </div>
      <p className="text-muted">
        {format === 'gif' ? t.export.gif.runningNote : t.export.runningNote}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={exporter.cancel}>
          {t.export.cancel}
        </Button>
        <Button variant="secondary" onClick={onHide}>
          {t.export.keepEditing}
        </Button>
      </div>
    </div>
  );
}

export function ExportDone({ state }: { state: StateOf<'done'> }) {
  const t = useMessages();
  const locale = useLocale();
  const { format, file, savedAs, delivery } = state;
  const { exporter } = useSession();
  const [shareFailed, setShareFailed] = useState(false);
  // En muchos ordenadores existe la función, pero no admite archivos.
  const canShare = 'canShare' in navigator && navigator.canShare({ files: [file] });
  const share = () => {
    setShareFailed(false);
    exporter.share().catch((error: unknown) => {
      console.error(error);
      setShareFailed(true);
    });
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <Check className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-medium break-words">{savedAs ?? file.name}</p>
          <p className="text-muted">
            {formatBytes(file.size, locale)} · {t.export.deliveries[delivery ?? 'pending']}
          </p>
        </div>
      </div>
      {shareFailed && (
        <p role="alert" className="text-danger">
          {t.export.shareFailed}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={exporter.dismiss}>
          {delivery ? t.export.another : t.export.discard}
        </Button>
        {canShare && (
          <Button variant="secondary" onClick={share}>
            <Share2 className="size-4" aria-hidden="true" />
            {t.export.share}
          </Button>
        )}
        {savedAs === null && (
          <Button onClick={exporter.download}>
            <Download className="size-4" aria-hidden="true" />
            {format === 'gif' ? t.export.gif.download : t.export.download}
          </Button>
        )}
      </div>
    </div>
  );
}

export function ExportFailed({ state: { code, detail } }: { state: StateOf<'failed'> }) {
  const t = useMessages();
  const { exporter } = useSession();
  // `detail` es la clave del archivo cuando el problema es suyo.
  const name = useDocument((document) => document.assets[detail]?.name) ?? '';
  return (
    <div className="flex flex-col gap-4">
      <p role="alert">{t.export.errors[code](name)}</p>
      <Button onClick={exporter.dismiss} className="self-end">
        {t.export.back}
      </Button>
    </div>
  );
}
