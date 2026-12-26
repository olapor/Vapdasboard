import { X } from 'lucide-react';
import { useStore } from 'zustand';
import { useMessages } from '@/i18n';
import { IconButton } from '@/ui/icon-button';
import { useSession } from '../session/session-context';

export function SubtitleNotice() {
  const t = useMessages();
  const { subtitles } = useSession();
  const notices = useStore(subtitles.store, (state) => state.notices);
  if (notices.length === 0) return null;
  return (
    <div className="flex shrink-0 items-start gap-1 rounded-ctl bg-raised py-1 pr-1 pl-3 text-left">
      <div role="status" className="min-w-0 grow py-1.5 wrap-anywhere">
        {notices.map((notice, index) => (
          <p key={index} className={notice.status === 'failed' ? 'text-danger' : undefined}>
            {notice.status === 'failed'
              ? t.captions.failed(notice.name)
              : t.captions.imported(notice.name, notice.count, notice.track)}
            {notice.status === 'imported' && notice.discarded > 0 && (
              <> {t.captions.discarded(notice.discarded)}</>
            )}
          </p>
        ))}
      </div>
      <IconButton label={t.captions.dismiss} onClick={subtitles.dismiss}>
        <X className="size-4" aria-hidden="true" />
      </IconButton>
    </div>
  );
}
