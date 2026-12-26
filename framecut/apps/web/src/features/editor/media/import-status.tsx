import { X } from 'lucide-react';
import { useMessages } from '@/i18n';
import { IconButton } from '@/ui/icon-button';
import { useSession } from '../session/session-context';
import type { ImportEntry } from './importer';

export function ImportStatus({ entry }: { entry: ImportEntry }) {
  const { importer } = useSession();
  const t = useMessages();
  const running = entry.status === 'running';
  return (
    <li className="flex items-start gap-1 rounded-ctl bg-raised py-1 pr-1 pl-3">
      <div className="min-w-0 grow py-1.5">
        <p className="truncate font-medium">{entry.name}</p>
        {entry.status === 'running' && (
          <progress
            aria-label={t.media.importing(entry.name)}
            value={entry.progress > 0 ? entry.progress : undefined}
            className="mt-1.5 block h-1.5 w-full accent-edge"
          />
        )}
        {entry.status === 'failed' && (
          <p role="alert" className="text-danger">
            {t.media.errors[entry.error.code](entry.error.detail)}
          </p>
        )}
        {entry.status === 'no-audio' && (
          <p role="alert" className="text-muted">
            {t.media.noAudio(entry.codec)}
          </p>
        )}
      </div>
      <IconButton
        label={running ? t.media.cancelImport(entry.name) : t.media.dismiss(entry.name)}
        onClick={() => importer.dismiss(entry.id)}
      >
        <X className="size-4" aria-hidden="true" />
      </IconButton>
    </li>
  );
}
