import { useEffect, useRef, useState } from 'react';
import { FLICKS_PER_SECOND } from '@framecut/core';
import { formatDuration } from '@/features/editor/media/format';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { cx } from '@/ui/cx';
import { Play, Scissors } from '@/ui/icons';
import type { Proposal } from './runner';

interface MomentPickerProps {
  file: File;
  /** Del que más puntúa al que menos. */
  moments: readonly Proposal[];
  suggested: number;
  onChoose: (ids: readonly string[]) => void;
}

/** Los momentos encontrados: se ven en el original, sin crear nada, y se eligen. */
export function MomentPicker({ file, moments, suggested, onChoose }: MomentPickerProps) {
  const a = useMessages().automation;
  const t = a.moments;
  const video = useRef<HTMLVideoElement>(null);
  const [url, setUrl] = useState<string>();
  const [unplayable, setUnplayable] = useState(false);
  const [playing, setPlaying] = useState<Proposal>();
  const [chosen, setChosen] = useState<ReadonlySet<string>>(
    () => new Set(moments.slice(0, suggested).map(({ id }) => id)),
  );
  useEffect(() => {
    const created = URL.createObjectURL(file);
    queueMicrotask(() => setUrl(created));
    return () => URL.revokeObjectURL(created);
  }, [file]);

  const play = (moment: Proposal) => {
    const element = video.current;
    if (!element) return;
    setPlaying(moment);
    element.currentTime = moment.source.from;
    element.play().catch(() => undefined);
    element.scrollIntoView({ block: 'nearest' });
  };
  const toggle = (id: string) =>
    setChosen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <section aria-label={t.title} className="flex flex-col gap-4">
      <div>
        <h4 className="font-wide text-lg font-semibold">{t.title}</h4>
        <p className="text-muted">{t.hint}</p>
      </div>
      {unplayable ? (
        <p>{t.noVideo}</p>
      ) : (
        <video
          ref={video}
          src={url}
          controls
          playsInline
          preload="metadata"
          aria-label={a.preview(file.name)}
          onError={() => setUnplayable(true)}
          onTimeUpdate={({ currentTarget }) => {
            if (!playing || currentTarget.currentTime < playing.source.to) return;
            currentTarget.pause();
            setPlaying(undefined);
          }}
          className="max-h-72 w-full rounded-ctl bg-well"
        />
      )}
      <ol className="flex flex-col gap-2">
        {moments.map((moment, index) => {
          const { id, score, reasons, advice, text, start, end } = moment;
          const number = index + 1;
          return (
            <li
              key={id}
              className={cx(
                'flex gap-3 rounded-box p-3',
                chosen.has(id) ? 'bg-raised' : 'bg-stage',
                playing?.id === id && 'outline-2 outline-edge',
              )}
            >
              <input
                type="checkbox"
                className="switch mt-1 shrink-0"
                aria-label={t.include(number)}
                checked={chosen.has(id)}
                onChange={() => toggle(id)}
              />
              <div className="flex min-w-0 grow flex-col gap-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <strong className="font-wide text-xl tabular-nums">
                    <span aria-hidden="true">{score}</span>
                    <span className="sr-only">{t.score(score)}</span>
                  </strong>
                  <span className="text-muted tabular-nums">
                    {formatDuration(Math.round(moment.source.from) * FLICKS_PER_SECOND)} ·{' '}
                    {Math.round((end - start) / FLICKS_PER_SECOND)} s
                  </span>
                </div>
                <p className="line-clamp-3">{text}</p>
                <p className="text-muted">
                  {reasons.map((reason) => t.reasons[reason]).join(' · ')}
                </p>
                {advice.length > 0 && (
                  <p className="text-muted">
                    {t.improve} {advice.map((tip) => t.advice[tip]).join(' · ')}
                  </p>
                )}
              </div>
              {!unplayable && (
                <button
                  type="button"
                  aria-label={t.play(number)}
                  onClick={() => play(moment)}
                  className="grid size-11 shrink-0 place-items-center rounded-full bg-panel hover:bg-hover"
                >
                  <Play className="size-5" aria-hidden="true" />
                </button>
              )}
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap gap-2">
        <Button className="h-12" disabled={chosen.size === 0} onClick={() => onChoose([...chosen])}>
          <Scissors className="size-4" aria-hidden="true" /> {t.create(chosen.size)}
        </Button>
        <Button variant="secondary" className="h-12" onClick={() => onChoose([])}>
          {t.skip}
        </Button>
      </div>
    </section>
  );
}
