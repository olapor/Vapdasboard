import { useEffect, useState } from 'react';
import {
  Ellipsis,
  Download,
  Image as ImageIcon,
  PencilLine,
  RotateCcw,
  Send,
  Share2,
  SpellCheck,
} from '@/ui/icons';
import { projectDuration } from '@framecut/core';
import { formatBytes, formatDuration } from '@/features/editor/media/format';
import { useLocale, useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { download } from '@/ui/download';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/ui/menu';
import { Progress } from '@/ui/progress';
import { captionLines } from './corrections';
import { MomentPicker } from './moment-picker';
import type { Item, Output, Publication, Runner } from './runner';

interface OutputActions {
  runner: Runner;
  onEdit: (output: Output) => void;
  onCover: (output: Output) => void;
  onCaptions: (output: Output) => void;
  /** Hay algo en marcha: no se puede empezar otra cosa. */
  busy: boolean;
}

export function ItemCard({ item, ...actions }: OutputActions & { item: Item }) {
  const t = useMessages();
  const a = t.automation;
  const { name, status, step, value, part, parts, warning, failure, outputs } = item;
  const doing = parts > 1 ? `${a.steps[step]}, ${a.ofParts(part, parts)}` : a.steps[step];
  const percent = `${Math.round(value * 100)} %`;
  return (
    <li className="flex flex-col gap-3 rounded-box bg-panel p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="min-w-0 truncate text-base font-semibold">{name}</h3>
        <p role="status" className="shrink-0 text-muted">
          {status === 'working' ? percent : a.status[status]}
        </p>
      </div>
      {status === 'working' && (
        <div className="flex flex-col gap-1.5">
          <Progress label={`${doing}: ${name}`} value={value} text={percent} />
          <p className="text-muted">{doing}…</p>
        </div>
      )}
      {item.proposals && (
        <MomentPicker {...item.proposals} onChoose={(ids) => actions.runner.choose(item.id, ids)} />
      )}
      {warning && <p className="text-edge">{a.warnings[warning]}</p>}
      {failure && (
        <p role="alert" className="text-danger">
          {failure.kind === 'media'
            ? t.media.errors[failure.code](failure.detail)
            : t.export.errors[failure.code](name)}
        </p>
      )}
      {outputs.length > 0 && (
        <ul className="flex flex-col gap-3">
          {outputs.map((output) => (
            <OutputRow key={output.id} output={output} {...actions} />
          ))}
        </ul>
      )}
    </li>
  );
}

const canShare = (file: File) =>
  typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });

function OutputRow({
  output,
  runner,
  onEdit,
  onCover,
  onCaptions,
  busy,
}: OutputActions & { output: Output }) {
  const t = useMessages();
  const a = t.automation;
  const locale = useLocale();
  const { file, name, document, publications, id } = output;
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const created = URL.createObjectURL(file);
    queueMicrotask(() => setUrl(created));
    return () => URL.revokeObjectURL(created);
  }, [file]);
  const { width, height } = document.settings;
  // Lo que ya está en una red no se puede cambiar desde aquí.
  const sent = publications.some(
    ({ status }) => status !== 'review' && status !== 'waiting' && status !== 'failed',
  );
  const editable = !sent && captionLines(document).length > 0;
  return (
    <li className="flex flex-col gap-3 rounded-box bg-raised p-3 sm:flex-row">
      <video
        src={url}
        controls
        playsInline
        preload="metadata"
        aria-label={a.preview(name)}
        style={{ aspectRatio: `${width} / ${height}` }}
        className="mx-auto max-h-72 max-w-full shrink-0 rounded-ctl bg-well sm:mx-0 sm:max-h-56 sm:max-w-56"
      />
      <div className="flex min-w-0 grow flex-col gap-3">
        <div>
          <p className="font-semibold break-words">{name}</p>
          <p className="text-muted tabular-nums">
            {formatDuration(projectDuration(document))} · {width} × {height} ·{' '}
            {formatBytes(file.size, locale)}
          </p>
        </div>
        {output.redoing !== undefined && (
          <div className="flex flex-col gap-1.5">
            <Progress
              label={`${a.corrections.redoing}: ${name}`}
              value={output.redoing}
              text={`${Math.round(output.redoing * 100)} %`}
            />
            <p className="text-muted">{a.corrections.redoing}…</p>
          </div>
        )}
        {output.redoFailed && (
          <p role="alert" className="text-danger">
            {a.corrections.failed}
          </p>
        )}
        {publications.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {publications.map((publication) => (
              <PublicationRow
                key={publication.accountId}
                publication={publication}
                onPublish={() => void runner.publish(id, publication.accountId)}
                disabled={output.redoing !== undefined}
              />
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => {
              download(file, file.name);
              runner.markDelivered(id);
            }}
          >
            <Download className="size-4" aria-hidden="true" /> {a.save}
          </Button>
          {canShare(file) && (
            <Button
              variant="secondary"
              onClick={() =>
                void navigator.share({ files: [file] }).then(
                  () => runner.markDelivered(id),
                  // Cerrar el menú de compartir no es un error.
                  () => undefined,
                )
              }
            >
              <Share2 className="size-4" aria-hidden="true" /> {a.share}
            </Button>
          )}
          <Menu>
            <MenuTrigger asChild>
              <Button variant="secondary" aria-label={a.moreFor(name)}>
                <Ellipsis className="size-4" aria-hidden="true" /> {a.more}
              </Button>
            </MenuTrigger>
            <MenuContent>
              {editable && (
                <MenuItem disabled={busy} onSelect={() => onCaptions(output)}>
                  <SpellCheck className="size-4" aria-hidden="true" /> {a.corrections.open}
                </MenuItem>
              )}
              <MenuItem onSelect={() => onCover(output)}>
                <ImageIcon className="size-4" aria-hidden="true" /> {a.texts}
              </MenuItem>
              <MenuItem onSelect={() => onEdit(output)}>
                <PencilLine className="size-4" aria-hidden="true" /> {a.edit}
              </MenuItem>
            </MenuContent>
          </Menu>
        </div>
      </div>
    </li>
  );
}

function PublicationRow({
  publication,
  onPublish,
  disabled,
}: {
  publication: Publication;
  onPublish: () => void;
  disabled: boolean;
}) {
  const c = useMessages().automation.channels;
  const locale = useLocale();
  const failed = publication.status === 'failed';
  const state = failed
    ? (c.errors[publication.code] ?? c.errors['unavailable'])
    : publication.status === 'uploading'
      ? c.status.uploading(Math.round(publication.value * 100))
      : publication.status === 'scheduled'
        ? c.status.scheduled(
            new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeStyle: 'short' }).format(
              publication.at,
            ),
          )
        : c.status[publication.status];
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="font-medium">{c.networks[publication.network]}</span>
      <span role="status" className={failed ? 'text-danger' : 'text-muted'}>
        {state}
      </span>
      {(publication.status === 'published' || publication.status === 'scheduled') &&
        publication.url && (
          <a
            href={publication.url}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-4 hover:text-edge"
          >
            {c.view}
          </a>
        )}
      {publication.status === 'review' && (
        <Button disabled={disabled} onClick={onPublish}>
          <Send className="size-4" aria-hidden="true" />{' '}
          {c.publishNow(c.networks[publication.network])}
        </Button>
      )}
      {failed && (
        <button
          type="button"
          disabled={disabled}
          onClick={onPublish}
          className="inline-flex min-h-8 items-center gap-1 rounded-ctl underline underline-offset-4 hover:text-edge pointer-coarse:min-h-11"
        >
          <RotateCcw className="size-3.5" aria-hidden="true" /> {c.retry}
        </button>
      )}
    </li>
  );
}
