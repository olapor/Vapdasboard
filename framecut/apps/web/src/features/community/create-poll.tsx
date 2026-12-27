import { useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { TextField } from '@/features/account/form-parts';
import { loadNiche } from '@/features/automation/ideas';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { pickFiles } from '@/ui/pick-files';
import { Segmented } from '@/ui/segmented';
import { codeOf, createPoll } from './community-client';
import { ErrorText, NicheSelect } from './parts';
import { previewOf, shrinkImage } from './shrink-image';
import { OPTIONS, POLL_KINDS } from './types';
import type { Option, PollKind } from './types';

export function CreatePoll({
  onCancel,
  onCreated,
}: {
  onCancel: () => void;
  onCreated: () => void;
}) {
  const c = useMessages().community;
  const [kind, setKind] = useState<PollKind>('titles');
  const [question, setQuestion] = useState(c.polls.defaultQuestion);
  const [niche, setNiche] = useState(loadNiche);
  const [titles, setTitles] = useState({ a: '', b: '' });
  const [images, setImages] = useState<Partial<Record<Option, string>>>({});
  const [missing, setMissing] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();

  const pick = async (option: Option) => {
    const [file] = await pickFiles({ accept: 'image/*' });
    if (!file) return;
    const image = await shrinkImage(file);
    setMissing(false);
    setError(image ? undefined : 'invalid_image');
    if (image) setImages((current) => ({ ...current, [option]: image }));
  };
  const publish = () => {
    if (sending || !niche) return;
    const { a, b } = kind === 'titles' ? titles : images;
    setMissing(kind === 'thumbnails' && (!a || !b));
    if (!a || !b) return;
    setSending(true);
    setError(undefined);
    createPoll({ kind, question, niche, a, b }).then(onCreated, (problem: unknown) => {
      setError(codeOf(problem));
      setSending(false);
    });
  };

  return (
    <form
      aria-label={c.polls.create}
      className="flex flex-col gap-4 rounded-box bg-panel p-4 sm:p-5"
      onSubmit={(event) => {
        event.preventDefault();
        publish();
      }}
    >
      <Segmented
        label={c.polls.kind}
        value={kind}
        options={POLL_KINDS.map((value) => ({ value, label: c.polls.kinds[value] }))}
        onChange={setKind}
      />
      <TextField
        label={c.polls.question}
        value={question}
        minLength={3}
        maxLength={120}
        onChange={(event) => setQuestion(event.target.value)}
      />
      {kind === 'titles' ? (
        OPTIONS.map((option) => (
          <TextField
            key={option}
            label={c.polls.titles[option]}
            value={titles[option]}
            maxLength={100}
            onChange={(event) => setTitles({ ...titles, [option]: event.target.value })}
          />
        ))
      ) : (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-3">
            {OPTIONS.map((option) => {
              const image = images[option];
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => void pick(option)}
                  className="flex min-h-32 min-w-0 flex-col items-center justify-center gap-2 rounded-box border border-dashed border-control bg-raised p-3 font-medium hover:bg-hover"
                >
                  {image ? (
                    // Está en memoria, recién reducida: no hay nada que optimizar.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={previewOf(image)}
                      alt=""
                      className="max-h-72 w-full rounded-ctl object-contain"
                    />
                  ) : (
                    <ImagePlus className="size-6 text-muted" aria-hidden="true" />
                  )}
                  {image ? c.polls.change[option] : c.polls.choose[option]}
                </button>
              );
            })}
          </div>
          <p className="text-muted">{c.polls.imagesHint}</p>
          {missing && (
            <p role="alert" className="text-danger">
              {c.polls.missingImages}
            </p>
          )}
        </div>
      )}
      <NicheSelect value={niche} onChange={setNiche} none={c.chooseNiche} required />
      <ErrorText code={error} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>
          {c.cancel}
        </Button>
        <Button type="submit" disabled={sending}>
          {c.polls.publish}
        </Button>
      </div>
    </form>
  );
}
