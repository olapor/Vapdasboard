'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useCloudFeatures } from '@/features/account/cloud-features';
import { useAccountSession } from '@/features/account/session-store';
import { JointShell } from '@/features/automation/joint-shell';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Segmented } from '@/ui/segmented';
import { codeOf, readMe, unblock } from './community-client';
import { JoinForm } from './join-form';
import { ErrorText, LoadFailed, Loading, Rules, SignIn } from './parts';
import type { Tell } from './post-menu';
import { PollsSection } from './polls-section';
import { RecipesSection } from './recipes-section';
import type { Me } from './types';
import { useLoad } from './use-load';
import { VoteSection } from './vote-section';

export function CommunityScreen() {
  const c = useMessages().community;
  return (
    <JointShell title={c.title} intro={c.intro}>
      <Entrance />
    </JointShell>
  );
}

function Entrance() {
  const { accounts } = useCloudFeatures();
  const session = useAccountSession();
  const c = useMessages().community;
  if (!accounts) return <p className="rounded-box bg-panel p-6 text-base">{c.off}</p>;
  if (session.status === 'unknown') return <Loading />;
  if (session.status === 'anonymous') {
    return (
      <div className="flex flex-col items-start gap-4 rounded-box bg-panel p-6 sm:p-10">
        <p className="text-base">{c.signIn}</p>
        <SignIn />
      </div>
    );
  }
  return <Membership key={session.id} />;
}

function Membership() {
  const c = useMessages().community;
  const { state, reload, setData } = useLoad(readMe);
  // Si falla, se queda lo que había: es solo un aviso de cuánto se puede publicar.
  const refresh = () =>
    void readMe().then(
      (me) => setData(() => me),
      () => undefined,
    );
  if (state.status === 'loading') return <Loading />;
  if (state.status === 'failed' && state.code === 'not_installed') {
    return <p className="rounded-box bg-panel p-6 text-base">{c.soon}</p>;
  }
  if (state.status === 'failed') {
    return <LoadFailed code={state.code} onRetry={() => void reload()} />;
  }
  if (state.data.alias === null) return <JoinForm onJoined={(me) => setData(() => me)} />;
  return <Sections me={state.data} alias={state.data.alias} onChanged={refresh} />;
}

const TABS = ['vote', 'polls', 'recipes'] as const;
type Tab = (typeof TABS)[number];

function Sections({ me, alias, onChanged }: { me: Me; alias: string; onChanged: () => void }) {
  const c = useMessages().community;
  const [tab, setTab] = useState<Tab>('vote');
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState<Parameters<Tell>[0]>();
  const go = (next: Tab, create = false) => {
    setMessage(undefined);
    setCreating(create);
    setTab(next);
  };
  const shared = { me, onTell: setMessage, onChanged };
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Segmented
        label={c.sections}
        value={tab}
        options={TABS.map((value) => ({ value, label: c.tabs[value] }))}
        onChange={(next) => go(next)}
      />
      {/* Siempre presente: un lector de pantalla solo lee lo que cambia dentro. */}
      <div role="status" className="empty:absolute">
        {message && 'text' in message && message.text && (
          <p className="rounded-box bg-panel p-4 text-base">{message.text}</p>
        )}
      </div>
      {message && 'code' in message && <ErrorText code={message.code} />}
      {tab === 'vote' && <VoteSection {...shared} onAsk={() => go('polls', true)} />}
      {tab === 'polls' && (
        <PollsSection
          {...shared}
          creating={creating}
          onCreating={setCreating}
          onVote={() => go('vote')}
        />
      )}
      {tab === 'recipes' && <RecipesSection {...shared} />}
      <Settings {...{ me, alias, onChanged }} onTell={setMessage} />
    </div>
  );
}

function Settings({
  me,
  alias,
  onChanged,
  onTell,
}: {
  me: Me;
  alias: string;
  onChanged: () => void;
  onTell: Tell;
}) {
  const c = useMessages().community;
  return (
    <div className="mt-4 border-t border-line pt-2">
      <p className="py-2 wrap-anywhere text-muted">{c.signedAs(alias)}</p>
      <details className="group">
        <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 self-start rounded-ctl font-medium hover:text-edge pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden">
          <ChevronDown className="size-4 group-open:rotate-180" aria-hidden="true" />
          {c.settings}
        </summary>
        <div className="flex flex-col gap-6 py-3">
          <section className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold font-wide">{c.rulesTitle}</h2>
            <Rules />
          </section>
          <section className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold font-wide">{c.blockedTitle}</h2>
            {me.blocked.length === 0 ? (
              <p className="text-muted">{c.noBlocked}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {me.blocked.map(({ id, alias: name }) => (
                  <li key={id} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 wrap-anywhere">{name}</span>
                    <Button
                      variant="secondary"
                      aria-label={c.unblockName(name)}
                      onClick={() =>
                        void unblock(id).then(onChanged, (error: unknown) =>
                          onTell({ code: codeOf(error) }),
                        )
                      }
                    >
                      {c.unblock}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </details>
    </div>
  );
}
