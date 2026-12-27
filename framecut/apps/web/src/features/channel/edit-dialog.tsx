import { useId, useState } from 'react';
import type { ChannelVideo, VideoChanges } from '@framecut/cloud';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Dialog } from '@/ui/dialog';
import { Field } from '@/ui/field';
import { saveVideo } from './channel-client';
import { errorCode, Problem } from './problem';
import { cleanChanges, isScheduled } from './videos';

const PRIVACIES = ['public', 'unlisted', 'private'] as const;
const TITLE_MAX = 100;
const DESCRIPTION_MAX = 5000;

interface EditDialogProps {
  accountId: string;
  video: ChannelVideo;
  onClose: () => void;
  onSaved: (changes: VideoChanges) => void;
}

export function EditDialog({ onClose, ...props }: EditDialogProps) {
  const { form } = useMessages().channel;
  return (
    <Dialog open onOpenChange={onClose} title={form.title}>
      <EditForm {...props} />
    </Dialog>
  );
}

function EditForm({ accountId, video, onSaved }: Omit<EditDialogProps, 'onClose'>) {
  const { form } = useMessages().channel;
  const hints = useId();
  const [title, setTitle] = useState(video.title);
  const [description, setDescription] = useState(video.description);
  const [privacy, setPrivacy] = useState(
    () => PRIVACIES.find((value) => value === video.privacy) ?? 'private',
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const scheduled = isScheduled(video);
  const changes = cleanChanges({ title, description, privacy });
  const blocked = saving || changes.title === '';

  const save = () => {
    if (blocked) return;
    setSaving(true);
    setError(undefined);
    saveVideo(accountId, video.id, changes).then(
      () => onSaved(changes),
      (problem: unknown) => {
        setError(errorCode(problem));
        setSaving(false);
      },
    );
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <div>
        <Field label={form.name}>
          {(id) => (
            <input
              id={id}
              className="field"
              required
              maxLength={TITLE_MAX}
              aria-describedby={`${hints}-title`}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          )}
        </Field>
        <p id={`${hints}-title`} className="mt-1 text-xs text-muted tabular-nums">
          {form.length(title.length, TITLE_MAX)}
        </p>
      </div>
      <div>
        <Field label={form.description}>
          {(id) => (
            <textarea
              id={id}
              rows={7}
              className="field h-auto py-2 pointer-coarse:h-auto"
              maxLength={DESCRIPTION_MAX}
              aria-describedby={`${hints}-description`}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          )}
        </Field>
        <p id={`${hints}-description`} className="mt-1 text-xs text-muted tabular-nums">
          {form.length(description.length, DESCRIPTION_MAX)}
        </p>
      </div>
      {/[<>]/.test(title + description) && <p className="text-muted">{form.symbols}</p>}
      <Field label={form.privacy}>
        {(id) => (
          <select
            id={id}
            className="field"
            value={privacy}
            onChange={(event) => setPrivacy(event.target.value as VideoChanges['privacy'])}
          >
            {PRIVACIES.map((value) => (
              <option key={value} value={value}>
                {scheduled && value === 'private' ? form.untilDate : form.privacies[value]}
              </option>
            ))}
          </select>
        )}
      </Field>
      {scheduled && privacy !== 'private' && (
        <p role="alert" className="text-edge">
          {form.unschedules[privacy]}
        </p>
      )}
      {error && <Problem code={error} doing="update" />}
      <Button
        type="submit"
        // `aria-disabled` conserva el foco mientras se guarda.
        aria-disabled={blocked}
        className="self-end aria-disabled:opacity-50"
      >
        {saving ? form.saving : form.save}
      </Button>
    </form>
  );
}
