import { Plus } from 'lucide-react';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { myPolls } from './community-client';
import { CreatePoll } from './create-poll';
import { Empty, LoadFailed, Loading, OptionResult, percentages, useNicheName } from './parts';
import { PostMenu } from './post-menu';
import type { Tell } from './post-menu';
import { OPTIONS } from './types';
import type { Me } from './types';
import { useLoad } from './use-load';

interface PollsSectionProps {
  me: Me;
  creating: boolean;
  onCreating: (creating: boolean) => void;
  onTell: Tell;
  onChanged: () => void;
  onVote: () => void;
}

export function PollsSection({
  me,
  creating,
  onCreating,
  onTell,
  onChanged,
  onVote,
}: PollsSectionProps) {
  const c = useMessages().community;
  const nicheName = useNicheName();
  const { state, reload, setData } = useLoad(myPolls);

  return (
    <div className="flex flex-col gap-4">
      {!creating && (
        <Button
          className="self-start"
          onClick={() => {
            onTell({ text: '' });
            onCreating(true);
          }}
        >
          <Plus className="size-4" aria-hidden="true" /> {c.polls.create}
        </Button>
      )}
      {creating &&
        (me.postsLeft === 0 ? (
          <p role="status" className="rounded-box bg-panel p-4 text-base">
            {c.postsLeft}
          </p>
        ) : me.votesNeeded > 0 ? (
          <div className="flex flex-col items-start gap-3 rounded-box bg-panel p-4">
            <p role="status" className="text-base">
              {c.polls.votesNeeded(me.votesNeeded)}
            </p>
            <Button onClick={onVote}>{c.polls.goVote}</Button>
          </div>
        ) : (
          <CreatePoll
            onCancel={() => onCreating(false)}
            onCreated={() => {
              onCreating(false);
              onTell({ text: c.polls.published });
              onChanged();
              void reload();
            }}
          />
        ))}
      {state.status === 'loading' && <Loading />}
      {state.status === 'failed' && <LoadFailed code={state.code} onRetry={() => void reload()} />}
      {state.status === 'ready' && state.data.length === 0 && !creating && (
        <Empty title={c.polls.empty}>{c.polls.emptyBody}</Empty>
      )}
      {state.status === 'ready' && state.data.length > 0 && (
        <ul className="flex flex-col gap-4">
          {state.data.map((poll) => {
            const percent = percentages(poll.votes);
            const details = [c.votes(poll.votes.a + poll.votes.b), nicheName(poll.niche)];
            return (
              <li key={poll.id} className="flex flex-col gap-3 rounded-box bg-panel p-4 sm:p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-lg font-semibold wrap-anywhere font-wide">
                      {poll.question}
                    </h2>
                    <p className="mt-1 text-muted">{details.filter(Boolean).join(' · ')}</p>
                  </div>
                  <PostMenu
                    kind="poll"
                    id={poll.id}
                    name={poll.question}
                    onTell={onTell}
                    onGone={() => setData((polls) => polls.filter(({ id }) => id !== poll.id))}
                  />
                </div>
                {poll.hidden && <p className="text-edge">{c.hidden}</p>}
                <div className="grid grid-cols-2 gap-3">
                  {OPTIONS.map((option) => (
                    <OptionResult
                      key={option}
                      poll={poll}
                      option={option}
                      percent={percent[option]}
                    />
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
