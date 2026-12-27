import { useState } from 'react';
import { Ban, EllipsisVertical, Flag, Trash2 } from 'lucide-react';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { ConfirmDialog, Dialog } from '@/ui/dialog';
import { IconButton } from '@/ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/ui/menu';
import { block, codeOf, removePost, report } from './community-client';
import { ErrorText } from './parts';
import { REPORT_REASONS } from './types';
import type { Author, PostKind, ReportReason } from './types';

/** Lo que ha pasado, para contarlo donde se lea aunque la publicación desaparezca. */
export type Tell = (message: { text: string } | { code: string }) => void;

interface PostMenuProps {
  kind: PostKind;
  id: string;
  name: string;
  /** Falta si es de quien mira. */
  author?: Author;
  onTell: Tell;
  /** Ya no hay que enseñarla. Al bloquear, tampoco las demás de esa persona. */
  onGone: (blocked: Author | undefined) => void;
}

/** En lo de otros, denunciar y bloquear. En lo propio, eliminar. */
export function PostMenu({ kind, id, name, author, onTell, onGone }: PostMenuProps) {
  const c = useMessages().community;
  const [open, setOpen] = useState<'report' | 'block' | 'remove'>();
  const close = () => setOpen(undefined);
  const finish = (task: Promise<unknown>, text: string, blocked?: Author) =>
    void task.then(
      () => {
        onTell({ text });
        onGone(blocked);
      },
      (error: unknown) => onTell({ code: codeOf(error) }),
    );
  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <IconButton label={c.options(name)}>
            <EllipsisVertical className="size-4" aria-hidden="true" />
          </IconButton>
        </MenuTrigger>
        <MenuContent>
          {author ? (
            <>
              <MenuItem onSelect={() => setOpen('report')}>
                <Flag className="size-4" aria-hidden="true" /> {c.report.action}
              </MenuItem>
              <MenuItem onSelect={() => setOpen('block')}>
                <Ban className="size-4" aria-hidden="true" /> {c.block.action(author.alias)}
              </MenuItem>
            </>
          ) : (
            <MenuItem danger onSelect={() => setOpen('remove')}>
              <Trash2 className="size-4" aria-hidden="true" /> {c.remove.action}
            </MenuItem>
          )}
        </MenuContent>
      </Menu>
      {author && (
        <>
          <Dialog open={open === 'report'} onOpenChange={close} title={c.report.title}>
            <ReportForm
              onSend={(reason) => report(kind, id, reason)}
              onSent={() => {
                close();
                onTell({ text: c.report.done });
                onGone(undefined);
              }}
            />
          </Dialog>
          <ConfirmDialog
            open={open === 'block'}
            onOpenChange={close}
            title={c.block.title(author.alias)}
            description={c.block.body}
            confirmLabel={c.block.confirm}
            onConfirm={() => finish(block(author.id), c.block.done(author.alias), author)}
          />
        </>
      )}
      <ConfirmDialog
        open={open === 'remove'}
        onOpenChange={close}
        title={c.remove.title(name)}
        description={c.remove.body}
        confirmLabel={c.remove.confirm}
        onConfirm={() => finish(removePost(kind, id), c.remove.done)}
      />
    </>
  );
}

function ReportForm({
  onSend,
  onSent,
}: {
  onSend: (reason: ReportReason) => Promise<unknown>;
  onSent: () => void;
}) {
  const c = useMessages().community.report;
  const [reason, setReason] = useState<ReportReason>('spam');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (sending) return;
        setSending(true);
        setError(undefined);
        onSend(reason).then(onSent, (problem: unknown) => {
          setError(codeOf(problem));
          setSending(false);
        });
      }}
    >
      <fieldset>
        <legend className="mb-1.5 text-muted">{c.reason}</legend>
        {REPORT_REASONS.map((value) => (
          <label key={value} className="flex min-h-9 items-center gap-2 pointer-coarse:min-h-11">
            <input
              type="radio"
              name="reason"
              className="size-4 shrink-0 accent-edge pointer-coarse:size-5"
              checked={reason === value}
              onChange={() => setReason(value)}
            />
            {c.reasons[value]}
          </label>
        ))}
      </fieldset>
      <p className="text-muted">{c.note}</p>
      <ErrorText code={error} />
      <Button type="submit" className="self-end" disabled={sending}>
        {c.submit}
      </Button>
    </form>
  );
}
