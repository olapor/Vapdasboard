'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from '@/ui/icons';
import type { ChannelOverview, ChannelVideo } from '@framecut/cloud';
import type { SocialAccount } from '@/data/social-types';
import { useCloudFeatures } from '@/features/account/cloud-features';
import { useAccountSession } from '@/features/account/session-store';
import { loadRecipe, saveRecipe } from '@/features/automation/recipe';
import { JointShell } from '@/features/automation/joint-shell';
import { listAccounts } from '@/features/automation/social-client';
import { useLocale, useMessages } from '@/i18n';
import { RequestButton } from '@/features/orders/request-button';
import { Button, ButtonLink } from '@/ui/button';
import { Field } from '@/ui/field';
import { readChannel } from './channel-client';
import { CommentsDialog } from './comments-dialog';
import { EditDialog } from './edit-dialog';
import { ConnectLink, errorCode, Problem } from './problem';
import { VideoRow } from './video-row';
import { applyChanges, groupVideos, standout, worthRepeating } from './videos';

type Remote<T> = { status: 'loading' } | { status: 'failed'; code: string } | Ready<T>;
interface Ready<T> {
  status: 'ready';
  value: T;
}

/** Lee algo del servidor al aparecer, y otra vez cuando se pide. `read` tiene que ser estable. */
function useRemote<T>(read: () => Promise<T>) {
  const [state, setState] = useState<Remote<T>>({ status: 'loading' });
  const load = useCallback(
    () =>
      read().then(
        (value) => setState({ status: 'ready', value }),
        (error: unknown) => setState({ status: 'failed', code: errorCode(error) }),
      ),
    [read],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const reload = () => {
    setState({ status: 'loading' });
    void load();
  };
  const change = (update: (value: T) => T) =>
    setState((now) => (now.status === 'ready' ? { ...now, value: update(now.value) } : now));
  return { state, reload, change };
}

export function ChannelScreen() {
  const c = useMessages().channel;
  return (
    <JointShell title={c.title} intro={c.intro}>
      <Content />
    </JointShell>
  );
}

function Loading() {
  return (
    <p role="status" className="text-muted">
      {useMessages().channel.loading}
    </p>
  );
}

function Content() {
  const { networks, accounts } = useCloudFeatures();
  const session = useAccountSession();
  const t = useMessages();
  const c = t.channel;
  const { connect, networks: names } = t.automation.channels;
  if (!accounts) return <p className="text-muted">{c.off}</p>;
  if (session.status === 'unknown') return <Loading />;
  if (session.status === 'anonymous') {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-muted">{c.signIn}</p>
        <ButtonLink href="/entrar?seguir=/canal" variant="secondary" prefetch={false}>
          {c.signInAction}
        </ButtonLink>
      </div>
    );
  }
  if (networks.length === 0) {
    return (
      <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
        {(['youtube', 'tiktok'] as const).map((network) => (
          <RequestButton
            key={network}
            item={`channel:${network}`}
            label={connect(names[network])}
            channel
          />
        ))}
      </div>
    );
  }
  return <Accounts key={session.id} youtube={networks.includes('youtube')} />;
}

function Accounts({ youtube }: { youtube: boolean }) {
  const c = useMessages().channel;
  const { state, reload } = useRemote(listAccounts);
  const [chosen, setChosen] = useState<string>();
  if (state.status === 'loading') return <Loading />;
  if (state.status === 'failed') {
    return <Problem code={state.code} doing="overview" onRetry={reload} />;
  }
  const channels = state.value.filter(({ network }) => network === 'youtube');
  const account = channels.find(({ id }) => id === chosen) ?? channels[0];
  return (
    <div className="flex flex-col gap-6">
      {channels.length > 1 && (
        <div className="max-w-sm">
          <Field label={c.account}>
            {(id) => (
              <select
                id={id}
                className="field"
                value={account?.id}
                onChange={(event) => setChosen(event.target.value)}
              >
                {channels.map(({ id: value, name }) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
      )}
      {account ? (
        <Channel key={account.id} account={account} />
      ) : youtube ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-muted">{c.connect}</p>
          <ConnectLink label={c.connectAction} />
        </div>
      ) : (
        <p className="text-muted">{c.off}</p>
      )}
      {state.value.some(({ network }) => network === 'tiktok') && (
        <p className="max-w-prose text-muted">{c.tiktok}</p>
      )}
    </div>
  );
}

function Channel({ account }: { account: SocialAccount }) {
  const read = useCallback(() => readChannel(account.id), [account.id]);
  const { state, reload, change } = useRemote(read);
  if (state.status === 'loading') return <Loading />;
  if (state.status === 'failed') {
    return <Problem code={state.code} doing="overview" onRetry={reload} />;
  }
  return (
    <Overview
      accountId={account.id}
      overview={state.value}
      onRefresh={reload}
      onVideo={(changed) =>
        change((overview) => ({
          ...overview,
          videos: overview.videos.map((video) => (video.id === changed.id ? changed : video)),
        }))
      }
    />
  );
}

interface OverviewProps {
  accountId: string;
  overview: ChannelOverview;
  onRefresh: () => void;
  onVideo: (video: ChannelVideo) => void;
}

function Overview({ accountId, overview, onRefresh, onVideo }: OverviewProps) {
  const c = useMessages().channel;
  const number = new Intl.NumberFormat(useLocale());
  const [open, setOpen] = useState<{ dialog: 'edit' | 'comments'; video: ChannelVideo }>();
  const [saved, setSaved] = useState<string>();
  const { name, subscribers, views, videos } = overview;
  const { scheduled, latest } = groupVideos(videos);
  const best = standout(videos);
  const router = useRouter();
  const locale = useLocale();
  const [now] = useState(() => new Date());
  const repeat = worthRepeating(videos, now);
  const close = () => setOpen(undefined);
  const list = (group: readonly ChannelVideo[]) => (
    <ul className="flex flex-col gap-3">
      {group.map((video) => (
        <VideoRow
          key={video.id}
          video={video}
          saved={saved === video.id}
          onEdit={() => {
            setSaved(undefined);
            setOpen({ dialog: 'edit', video });
          }}
          onComments={() => setOpen({ dialog: 'comments', video })}
        />
      ))}
    </ul>
  );
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-wide text-xl font-semibold break-words">{name}</h2>
          <p className="mt-1 text-base text-muted tabular-nums">
            {subscribers !== undefined &&
              `${c.subscribers(subscribers, number.format(subscribers))} · `}
            {c.totalViews(views, number.format(views))}
          </p>
        </div>
        <Button variant="secondary" onClick={onRefresh}>
          <RefreshCw className="size-4" aria-hidden="true" /> {c.refresh}
        </Button>
      </div>
      {best && (
        <p className="max-w-prose text-base break-words">
          {c.insight(
            best.count,
            best.video.title,
            c.views(best.video.views, number.format(best.video.views)),
            number.format(best.median),
          )}
        </p>
      )}
      {repeat.length > 0 && (
        <section className="flex flex-col gap-3 rounded-box bg-panel p-4 sm:p-5">
          <h2 className="font-wide text-lg font-semibold">{c.repeat.title}</h2>
          <p className="max-w-prose text-base text-muted">{c.repeat.body}</p>
          <ul className="flex flex-col gap-2">
            {repeat.map((video) => (
              <li key={video.id} className="flex flex-wrap items-center gap-3">
                <span className="min-w-48 grow basis-0 font-medium wrap-anywhere">
                  {video.title}
                </span>
                <Button
                  variant="secondary"
                  aria-label={`${c.repeat.action}: ${video.title}`}
                  onClick={() => {
                    // El titular del anterior sirve de punto de partida: después se cambia.
                    saveRecipe({ ...loadRecipe(locale), title: video.title.slice(0, 120) });
                    router.push('/automatizar');
                  }}
                >
                  {c.repeat.action}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {videos.length === 0 && <p className="text-muted">{c.empty}</p>}
      {scheduled.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-wide text-lg font-semibold">{c.scheduled}</h2>
          {list(scheduled)}
        </section>
      )}
      {videos.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-wide text-lg font-semibold">{c.latest}</h2>
          {latest.length > 0 ? list(latest) : <p className="text-muted">{c.noLatest}</p>}
        </section>
      )}
      {open?.dialog === 'edit' && (
        <EditDialog
          accountId={accountId}
          video={open.video}
          onClose={close}
          onSaved={(changes) => {
            onVideo(applyChanges(open.video, changes));
            setSaved(open.video.id);
            close();
          }}
        />
      )}
      {open?.dialog === 'comments' && (
        <CommentsDialog accountId={accountId} video={open.video} onClose={close} />
      )}
    </div>
  );
}
