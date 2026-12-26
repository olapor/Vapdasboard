import { LoaderCircle, TriangleAlert } from 'lucide-react';
import { useStore } from 'zustand';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { useDocument, useSession } from '../session/session-context';

/** Todo lo que impide ver la imagen, o que esté completa, dicho encima de ella. */
export function MonitorNotice() {
  const t = useMessages();
  const { playback } = useSession();
  const { engine, loading, problems, soundBlocked } = useStore(playback.store);
  const assets = useDocument((document) => document.assets);

  const messages =
    engine === 'unsupported' || engine === 'failed'
      ? [t.monitor[engine]]
      : [
          ...(soundBlocked ? [t.monitor.soundBlocked] : []),
          ...problems.flatMap(({ assetId, reason }) => {
            const name = assets[assetId]?.name;
            return name === undefined ? [] : [t.monitor.problems[reason](name)];
          }),
        ];
  const waiting = engine === 'recovering' ? t.monitor.recovering : loading && t.monitor.loading;

  return (
    <div className="pointer-events-none absolute inset-3 flex flex-col items-center justify-end gap-2 overflow-hidden p-3 sm:inset-5">
      <div aria-live="polite">
        {waiting && (
          <p className="flex items-center gap-2 rounded-ctl bg-well/90 px-3 py-1.5">
            <LoaderCircle
              className="size-4 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
            {waiting}
          </p>
        )}
      </div>
      {messages.length > 0 && (
        <div
          role="alert"
          className="pointer-events-auto flex max-h-full max-w-md items-start gap-2 overflow-y-auto rounded-ctl bg-well/95 px-3 py-2"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
          <div className="flex flex-col items-start gap-2">
            {messages.map((message) => (
              <p key={message}>{message}</p>
            ))}
            {engine === 'failed' && (
              <Button onClick={() => window.location.reload()}>{t.reload}</Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
