import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChannelVideo, VideoComment } from '@framecut/cloud';
import { useLocale, useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Dialog } from '@/ui/dialog';
import { Field } from '@/ui/field';
import { readComments, sendReply } from './channel-client';
import { errorCode, Problem } from './problem';

/** Los que se piden a la red cada vez. */
const PAGE = 30;

interface CommentsProps {
  accountId: string;
  video: ChannelVideo;
}

export function CommentsDialog({ onClose, ...props }: CommentsProps & { onClose: () => void }) {
  const { thread } = useMessages().channel;
  return (
    <Dialog open onOpenChange={onClose} title={thread.title}>
      <p className="mb-4 break-words text-muted">{props.video.title}</p>
      <Comments {...props} />
    </Dialog>
  );
}

function Comments({ accountId, video }: CommentsProps) {
  const { thread } = useMessages().channel;
  const [comments, setComments] = useState<VideoComment[]>();
  const [error, setError] = useState<string>();
  const [replying, setReplying] = useState<string>();
  const [sent, setSent] = useState<string>();
  const load = useCallback(
    () =>
      readComments(accountId, video.id).then(
        (found) => {
          setComments(found);
          setError(undefined);
        },
        (problem: unknown) => setError(errorCode(problem)),
      ),
    [accountId, video.id],
  );
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="text-muted">
        {!comments && !error ? thread.loading : ''}
      </p>
      {error && (
        <Problem
          code={error}
          doing="comments"
          onRetry={() => {
            setError(undefined);
            void load();
          }}
        />
      )}
      {comments?.length === 0 && <p className="text-muted">{thread.empty}</p>}
      {comments && comments.length > 0 && (
        <ul className="flex flex-col divide-y divide-line">
          {comments.map((comment) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              sent={sent === comment.id}
              replying={replying === comment.id}
              onReplying={(open) => {
                setSent(undefined);
                setReplying(open ? comment.id : undefined);
              }}
              onSend={async (text) => {
                await sendReply(accountId, video.id, comment.id, text);
                setSent(comment.id);
                setReplying(undefined);
                void load();
              }}
            />
          ))}
        </ul>
      )}
      {comments && comments.length >= PAGE && (
        <p className="text-muted">{thread.latest(comments.length)}</p>
      )}
    </div>
  );
}

interface CommentItemProps {
  comment: VideoComment;
  /** Se le acaba de contestar. */
  sent: boolean;
  replying: boolean;
  onReplying: (open: boolean) => void;
  onSend: (text: string) => Promise<void>;
}

function CommentItem({ comment, sent, replying, onReplying, onSend }: CommentItemProps) {
  const c = useMessages().channel;
  const { thread } = c;
  const toggle = useRef<HTMLButtonElement>(null);
  const locale = useLocale();
  const { author, text, likes, replies } = comment;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const number = new Intl.NumberFormat(locale);
  return (
    <li className="flex flex-col gap-2 py-4 first:pt-0">
      <p className="break-words">
        <span className="font-semibold">{author}</span>{' '}
        <span className="text-muted">{date.format(new Date(comment.publishedAt))}</span>
      </p>
      <p dir="auto" className="break-words whitespace-pre-line">
        {text}
      </p>
      {likes > 0 && <p className="text-muted">{c.likes(number.format(likes))}</p>}
      {replies.length > 0 && (
        <ul
          aria-label={thread.replies(author)}
          className="flex flex-col gap-3 border-l border-line pl-3"
        >
          {replies.map((reply) => (
            <li key={reply.id}>
              <p className="font-semibold break-words">{reply.author}</p>
              <p dir="auto" className="break-words whitespace-pre-line">
                {reply.text}
              </p>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="text-muted">
        {sent ? thread.sent : ''}
      </p>
      <Button
        ref={toggle}
        variant="secondary"
        className="self-start"
        aria-label={thread.replyTo(author)}
        aria-expanded={replying}
        onClick={() => onReplying(!replying)}
      >
        {thread.reply}
      </Button>
      {replying && (
        <ReplyForm
          author={author}
          onSend={async (reply) => {
            await onSend(reply);
            // El formulario desaparece: sin esto, el foco se perdería.
            toggle.current?.focus();
          }}
        />
      )}
    </li>
  );
}

function ReplyForm({ author, onSend }: { author: string } & Pick<CommentItemProps, 'onSend'>) {
  const { thread } = useMessages().channel;
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  const blocked = sending || text.trim() === '';
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (blocked) return;
        setSending(true);
        setError(undefined);
        onSend(text.trim()).catch((problem: unknown) => {
          setError(errorCode(problem));
          setSending(false);
        });
      }}
    >
      <Field label={thread.text(author)}>
        {(id) => (
          <textarea
            id={id}
            rows={3}
            maxLength={2000}
            className="field h-auto py-2 pointer-coarse:h-auto"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        )}
      </Field>
      <p className="text-muted">{thread.publicNote}</p>
      {error && <Problem code={error} doing="reply" />}
      <Button type="submit" aria-disabled={blocked} className="self-end aria-disabled:opacity-50">
        {sending ? thread.sending : thread.send}
      </Button>
    </form>
  );
}
