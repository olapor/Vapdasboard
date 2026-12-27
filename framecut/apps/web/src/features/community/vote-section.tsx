import { useCallback, useEffect, useRef, useState } from 'react';
import type { NicheId } from '@/features/automation/ideas';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { codeOf, pollsToVote, vote } from './community-client';
import {
  Empty,
  ErrorText,
  LoadFailed,
  Loading,
  NicheSelect,
  optionCard,
  OptionContent,
  OptionResult,
  percentages,
  useNicheName,
} from './parts';
import { PostMenu } from './post-menu';
import type { Tell } from './post-menu';
import { OPTIONS } from './types';
import type { Author, Option, Results } from './types';
import { useLoad } from './use-load';

interface VoteSectionProps {
  onTell: Tell;
  onChanged: () => void;
  onAsk: () => void;
}

export function VoteSection(props: VoteSectionProps) {
  const c = useMessages().community;
  const [niche, setNiche] = useState<NicheId>();
  return (
    <div className="flex flex-col gap-4">
      <div className="sm:max-w-60">
        <NicheSelect value={niche} onChange={setNiche} none={c.allNiches} />
      </div>
      <Ballot key={niche ?? ''} niche={niche} {...props} />
    </div>
  );
}

/** Una votación detrás de otra. */
function Ballot({
  niche,
  onTell,
  onChanged,
  onAsk,
}: VoteSectionProps & { niche: NicheId | undefined }) {
  const c = useMessages().community;
  const nicheName = useNicheName();
  const { state, reload, restart, setData } = useLoad(
    useCallback(() => pollsToVote(niche), [niche]),
  );
  const [results, setResults] = useState<Results>();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  /** Al pasar a la siguiente desaparece el botón que tenía el foco: va a la pregunta nueva. */
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current || !heading.current) return;
    moveFocus.current = false;
    heading.current.focus();
  }, [state]);

  if (state.status === 'loading') return <Loading />;
  if (state.status === 'failed') {
    return <LoadFailed code={state.code} onRetry={() => void reload()} />;
  }
  const [poll] = state.data;
  if (!poll) {
    return (
      <Empty
        titleRef={heading}
        title={niche ? c.vote.emptyNiche : c.vote.empty}
        action={
          <>
            <Button onClick={onAsk}>{c.vote.ask}</Button>
            <Button variant="secondary" onClick={() => void reload()}>
              {c.vote.check}
            </Button>
          </>
        }
      >
        {niche ? c.vote.emptyNicheBody : c.vote.emptyBody}
      </Empty>
    );
  }

  const next = (blocked?: Author) => {
    setResults(undefined);
    setError(undefined);
    const rest = state.data.filter(({ id, author }) => id !== poll.id && author.id !== blocked?.id);
    // Se piden diez cada vez: al acabarlas puede haber más.
    if (rest.length > 0) setData(() => rest);
    else void restart();
    moveFocus.current = true;
  };
  const choose = (option: Option) => {
    if (sending) return;
    setSending(true);
    setError(undefined);
    onTell({ text: '' });
    vote(poll.id, option)
      .then(
        (counted) => {
          setResults(counted);
          onChanged();
        },
        (problem: unknown) => setError(codeOf(problem)),
      )
      .finally(() => setSending(false));
  };
  const percent = results && percentages(results);

  return (
    <article className="flex flex-col gap-4 rounded-box bg-panel p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2
            ref={heading}
            tabIndex={-1}
            className="text-xl font-semibold wrap-anywhere font-wide outline-none"
          >
            {poll.question}
          </h2>
          <p className="mt-1 wrap-anywhere text-muted">
            {[c.by(poll.author.alias), nicheName(poll.niche)].filter(Boolean).join(' · ')}
          </p>
        </div>
        <PostMenu
          key={poll.id}
          kind="poll"
          id={poll.id}
          name={poll.question}
          author={poll.author}
          onTell={onTell}
          onGone={(blocked) => {
            next(blocked);
            onChanged();
          }}
        />
      </div>
      <div role="group" aria-label={c.vote.title} className="grid grid-cols-2 gap-3">
        {OPTIONS.map((option) =>
          percent ? (
            <OptionResult
              key={`${poll.id}-${option}`}
              poll={poll}
              option={option}
              percent={percent[option]}
              mine={results.mine === option}
            />
          ) : (
            <button
              key={`${poll.id}-${option}`}
              type="button"
              aria-disabled={sending}
              onClick={() => choose(option)}
              className={`${optionCard} transition-colors hover:bg-hover aria-disabled:opacity-50`}
            >
              <OptionContent poll={poll} option={option} />
            </button>
          ),
        )}
      </div>
      <ErrorText code={error} />
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-muted">
          {results
            ? [results.mine && c.vote.chosen[results.mine], c.votes(results.a + results.b)]
                .filter(Boolean)
                .join(' ')
            : c.vote.hint}
        </p>
        {(results ?? error === 'post_not_found') && (
          <Button autoFocus onClick={() => next()}>
            {c.vote.next}
          </Button>
        )}
      </div>
    </article>
  );
}
