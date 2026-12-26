import { X } from 'lucide-react';
import { useStore } from 'zustand';
import { secondsToFlicks } from '@framecut/core';
import { useLocale, useMessages } from '@/i18n';
import { IconButton } from '@/ui/icon-button';
import { Progress } from '@/ui/progress';
import { formatPercent } from '../export/export-status';
import { formatBytes, formatDuration } from '../media/format';
import { useSession } from '../session/session-context';

/** Cómo van los subtítulos automáticos. No tapa nada: mientras tanto se puede seguir editando. */
export function AutoCaptionsStatus() {
  const t = useMessages();
  const locale = useLocale();
  const { auto, dismiss } = t.captions;
  const { transcriber } = useSession();
  const state = useStore(transcriber.store);
  if (state.status === 'idle') return null;

  const row =
    'flex w-full shrink-0 items-start gap-1 rounded-ctl bg-raised py-1 pr-1 pl-3 text-left';
  if (state.status === 'failed') {
    return (
      <div className={row}>
        <p role="alert" className="min-w-0 grow py-1.5 text-danger">
          {auto.errors[state.code]}
        </p>
        <IconButton label={dismiss} onClick={transcriber.dismiss}>
          <X className="size-4" aria-hidden="true" />
        </IconButton>
      </div>
    );
  }

  const describe = (): [string, number] => {
    switch (state.status) {
      case 'preparing':
        return [auto.preparing, 0];
      case 'downloading': {
        const [done, total] = [state.loaded, state.total].map((n) => formatBytes(n, locale));
        return [auto.downloading(done ?? '', total ?? ''), state.loaded / state.total];
      }
      case 'listening':
        return [auto.listening, state.done / state.total];
    }
  };
  const [text, value] = describe();
  const left = state.status === 'listening' ? state.secondsLeft : undefined;
  return (
    <div className={row}>
      <div className="flex min-w-0 grow flex-col gap-1.5 py-1.5">
        <p className="tabular-nums">{text}</p>
        <Progress
          label={auto.progress}
          value={value}
          text={`${text}. ${formatPercent(value, locale)}`}
        />
        {left !== undefined && (
          <p className="text-xs text-muted tabular-nums">
            {t.export.timeLeft(formatDuration(secondsToFlicks(left)))}
          </p>
        )}
      </div>
      <IconButton label={auto.cancel} onClick={transcriber.cancel}>
        <X className="size-4" aria-hidden="true" />
      </IconButton>
    </div>
  );
}
