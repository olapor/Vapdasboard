import type { ChannelVideo } from '@framecut/cloud';
import { ExternalLink, MessageSquare, PencilLine } from 'lucide-react';
import { useLocale, useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { isScheduled } from './videos';

interface VideoRowProps {
  video: ChannelVideo;
  /** Se acaba de cambiar. */
  saved: boolean;
  onEdit: () => void;
  onComments: () => void;
}

export function VideoRow({ video, saved, onEdit, onComments }: VideoRowProps) {
  const c = useMessages().channel;
  const locale = useLocale();
  const number = new Intl.NumberFormat(locale);
  const { title, thumbnail, privacy, publishAt, publishedAt, views, likes, comments } = video;
  const scheduled = isScheduled(video);
  const format = (value: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, options).format(new Date(value));
  const status = privacy === 'public' || privacy === 'unlisted' ? privacy : 'private';
  return (
    <li className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3 rounded-box bg-panel p-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4 sm:p-4">
      <div className="aspect-video self-start overflow-hidden rounded-ctl bg-well sm:row-span-2">
        {thumbnail && (
          // La sirve YouTube, ya a su tamaño.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={thumbnail}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            className="size-full object-cover"
          />
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <h3 dir="auto" className="text-base font-semibold break-words">
          {title}
        </h3>
        {scheduled && publishAt ? (
          <p className="text-edge">
            {c.status.scheduled(format(publishAt, { dateStyle: 'medium', timeStyle: 'short' }))}
          </p>
        ) : (
          <>
            <p className="text-muted">
              {c.status[status]} · {format(publishedAt, { dateStyle: 'medium' })}
            </p>
            <p className="text-muted tabular-nums">
              {[
                c.views(views, number.format(views)),
                c.likes(number.format(likes)),
                c.commentCount(comments, number.format(comments)),
              ].join(' · ')}
            </p>
          </>
        )}
        <p role="status">{saved ? c.form.saved : ''}</p>
      </div>
      <div className="col-span-2 flex flex-wrap gap-2 sm:col-span-1 sm:col-start-2">
        <Button variant="secondary" aria-label={c.actionFor(c.edit, title)} onClick={onEdit}>
          <PencilLine className="size-4" aria-hidden="true" /> {c.edit}
        </Button>
        {!scheduled && (
          <Button
            variant="secondary"
            aria-label={c.actionFor(c.comments, title)}
            onClick={onComments}
          >
            <MessageSquare className="size-4" aria-hidden="true" /> {c.comments}
          </Button>
        )}
        <a
          href={`https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`}
          target="_blank"
          rel="noreferrer"
          aria-label={c.actionFor(c.view, title)}
          className="inline-flex h-9 items-center gap-2 rounded-ctl px-2 text-muted underline underline-offset-4 hover:text-ink pointer-coarse:h-11"
        >
          <ExternalLink className="size-4" aria-hidden="true" /> {c.view}
        </a>
      </div>
    </li>
  );
}
