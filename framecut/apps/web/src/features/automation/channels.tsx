import { useCallback, useEffect, useState } from 'react';
import { Unplug } from 'lucide-react';
import type { NetworkId, Privacy, PublishOptions, SocialAccount } from '@/data/social-types';
import { useCloudFeatures } from '@/features/account/cloud-features';
import { useAccountSession } from '@/features/account/session-store';
import { useMessages } from '@/i18n';
import { ButtonLink } from '@/ui/button';
import { Checkbox } from '@/ui/checkbox';
import { ConfirmDialog } from '@/ui/dialog';
import { Field } from '@/ui/field';
import { IconButton } from '@/ui/icon-button';
import { defaultSchedule, EVERY, isUsable } from './schedule';
import type { Schedule } from './schedule';
import { disconnect, listAccounts, readOptions, SocialError } from './social-client';
import type { Channel } from './social-client';

/** Cómo se quiere publicar en una cuenta marcada. Sin `privacy`, falta decidirlo. */
export interface ChannelDraft extends Omit<Channel, 'privacy' | 'schedule'> {
  schedule?: Schedule | undefined;
  privacy: Privacy | undefined;
  options: PublishOptions | undefined;
  error?: string;
}
export type ChannelDrafts = Readonly<Record<string, ChannelDraft>>;

/** Las cuentas marcadas, o `undefined` si a alguna le falta algo por elegir. */
export function readyChannels(drafts: ChannelDrafts): Channel[] | undefined {
  const channels = Object.values(drafts).flatMap(
    ({ account, privacy, allow, madeForKids, schedule }) =>
      privacy && (!schedule || isUsable(schedule, new Date()))
        ? [{ account, privacy, allow, madeForKids, ...(schedule && { schedule }) }]
        : [],
  );
  return channels.length === Object.keys(drafts).length ? channels : undefined;
}

interface ChannelsProps {
  drafts: ChannelDrafts;
  onChange: (update: (drafts: ChannelDrafts) => ChannelDrafts) => void;
  text: string;
  onText: (text: string) => void;
  onSuggest: () => void;
}

type Accounts =
  { status: 'loading' } | { status: 'failed' } | { status: 'ready'; accounts: SocialAccount[] };

export function Channels({ drafts, onChange, text, onText, onSuggest }: ChannelsProps) {
  const { networks, accounts: enabled } = useCloudFeatures();
  const session = useAccountSession();
  const c = useMessages().automation.channels;
  if (!enabled || networks.length === 0) return <p className="text-muted">{c.off}</p>;
  if (session.status === 'unknown') return <p className="text-muted">{c.loading}</p>;
  if (session.status === 'anonymous') {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-muted">{c.signIn}</p>
        <ButtonLink href="/entrar?seguir=/automatizar" variant="secondary" prefetch={false}>
          {c.signInAction}
        </ButtonLink>
      </div>
    );
  }
  return (
    <Connected
      key={session.id}
      {...{ drafts, onChange, text, onText, onSuggest }}
      networks={networks}
    />
  );
}

function Connected({
  drafts,
  onChange,
  text,
  onText,
  onSuggest,
  networks,
}: ChannelsProps & { networks: NetworkId[] }) {
  const t = useMessages();
  const c = t.automation.channels;
  const [state, setState] = useState<Accounts>({ status: 'loading' });
  const [removing, setRemoving] = useState<SocialAccount>();
  const refresh = useCallback(
    () =>
      listAccounts().then(
        (accounts) => setState({ status: 'ready', accounts }),
        () => setState({ status: 'failed' }),
      ),
    [],
  );
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const patch = (id: string, changes: Partial<ChannelDraft>) =>
    onChange((all) => (all[id] ? { ...all, [id]: { ...all[id], ...changes } } : all));
  const drop = (id: string) =>
    onChange((all) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== id)));
  const toggle = (account: SocialAccount, on: boolean) => {
    if (!on) return drop(account.id);
    const allow = { comment: false, duet: false, stitch: false };
    const draft = { account, allow, madeForKids: false, privacy: undefined, options: undefined };
    onChange((all) => ({ ...all, [account.id]: draft }));
    readOptions(account.id).then(
      (options) => patch(account.id, { options }),
      (error: unknown) =>
        patch(account.id, { error: error instanceof SocialError ? error.code : 'unavailable' }),
    );
  };
  if (state.status === 'loading') return <p className="text-muted">{c.loading}</p>;
  const marked = Object.values(drafts);
  return (
    <div className="flex flex-col gap-4">
      {state.status === 'failed' && <p role="alert">{c.loadFailed}</p>}
      {state.status === 'ready' && state.accounts.length > 0 && (
        <ul className="flex flex-col gap-2">
          {state.accounts.map((account) => {
            const draft = drafts[account.id];
            const label = `${c.networks[account.network]}: ${account.name}`;
            return (
              <li key={account.id} className="flex flex-col gap-3 rounded-ctl bg-raised p-3">
                <div className="flex items-center justify-between gap-2">
                  <Checkbox
                    label={c.publishTo(label)}
                    checked={draft !== undefined}
                    onChange={(on) => toggle(account, on)}
                  />
                  <IconButton label={c.remove(label)} onClick={() => setRemoving(account)}>
                    <Unplug className="size-4" aria-hidden="true" />
                  </IconButton>
                </div>
                {draft?.error && (
                  <p role="alert" className="text-danger">
                    {c.errors[draft.error] ?? c.errors['unavailable']}
                  </p>
                )}
                {draft?.options && (
                  <ChannelOptions
                    draft={draft}
                    options={draft.options}
                    onChange={(changes) => patch(account.id, changes)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {marked.length > 0 && (
        <div className="flex flex-col gap-2">
          <Field label={c.text}>
            {(id) => (
              <textarea
                id={id}
                rows={5}
                maxLength={2000}
                className="field h-auto py-2 pointer-coarse:h-auto"
                value={text}
                onChange={(event) => onText(event.target.value)}
              />
            )}
          </Field>
          <p className="text-muted">
            {c.textHint}{' '}
            <button
              type="button"
              onClick={onSuggest}
              className="rounded-ctl text-ink underline underline-offset-4 hover:text-edge"
            >
              {c.suggest}
            </button>
          </p>
          {marked.some(({ account }) => account.network === 'tiktok') && (
            <p className="text-muted">{c.tiktokConsent}</p>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {networks.map((network) => (
          // Lleva fuera de la aplicación: tiene que ser un enlace normal.
          <a
            key={network}
            href={`/api/redes/conectar/${network}`}
            className="inline-flex h-9 items-center rounded-ctl bg-raised px-3.5 font-semibold hover:bg-hover pointer-coarse:h-11"
          >
            {c.connect(c.networks[network])}
          </a>
        ))}
      </div>
      <p className="text-muted">{c.safe}</p>
      <ConfirmDialog
        open={removing !== undefined}
        onOpenChange={() => setRemoving(undefined)}
        title={c.removeTitle(removing?.name ?? '')}
        description={c.removeBody}
        confirmLabel={c.removeAction}
        onConfirm={() => {
          if (!removing) return;
          drop(removing.id);
          void disconnect(removing.id).catch(console.error).then(refresh);
        }}
      />
    </div>
  );
}

const INTERACTIONS = ['comment', 'duet', 'stitch'] as const;

function ChannelOptions({
  draft,
  options,
  onChange,
}: {
  draft: ChannelDraft;
  options: PublishOptions;
  onChange: (changes: Partial<ChannelDraft>) => void;
}) {
  const c = useMessages().automation.channels;
  const { interactions } = options;
  const { schedule } = draft;
  return (
    <div className="flex flex-col gap-3">
      {options.schedule && (
        <Checkbox
          label={c.schedule}
          checked={schedule !== undefined}
          onChange={(on) =>
            // Lo programado sale siempre para todo el mundo.
            onChange(
              on
                ? { schedule: defaultSchedule(new Date()), privacy: 'public' }
                : { schedule: undefined, privacy: undefined },
            )
          }
        />
      )}
      {schedule && (
        <div className="flex flex-col gap-3">
          <Field label={c.first}>
            {(id) => (
              <input
                id={id}
                type="datetime-local"
                className="field"
                value={schedule.first}
                onChange={(event) =>
                  onChange({ schedule: { ...schedule, first: event.target.value } })
                }
              />
            )}
          </Field>
          <Field label={c.every}>
            {(id) => (
              <select
                id={id}
                className="field"
                value={schedule.every}
                onChange={(event) =>
                  onChange({
                    schedule: { ...schedule, every: event.target.value as Schedule['every'] },
                  })
                }
              >
                {EVERY.map((value) => (
                  <option key={value} value={value}>
                    {c.everyOptions[value]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {isUsable(schedule, new Date()) ? (
            <p className="text-muted">{c.scheduleNote}</p>
          ) : (
            <p role="alert" className="text-danger">
              {c.tooSoon}
            </p>
          )}
        </div>
      )}
      {!schedule && (
        <Field label={c.privacy}>
          {(id) => (
            // Sin elegir nada por la persona: lo exige TikTok, y publicar sin querer no tiene arreglo.
            <select
              id={id}
              className="field"
              value={draft.privacy ?? ''}
              onChange={(event) => onChange({ privacy: event.target.value as Privacy })}
            >
              <option value="" disabled>
                {c.choosePrivacy}
              </option>
              {options.privacies.map((value) => (
                <option key={value} value={value}>
                  {c.privacies[value]}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {interactions && (
        <fieldset>
          <legend className="text-muted">{c.allow}</legend>
          <div className="flex flex-wrap gap-x-5">
            {INTERACTIONS.filter((key) => interactions[key]).map((key) => (
              <Checkbox
                key={key}
                label={c.interactions[key]}
                checked={draft.allow[key]}
                onChange={(on) => onChange({ allow: { ...draft.allow, [key]: on } })}
              />
            ))}
          </div>
        </fieldset>
      )}
      {draft.account.network === 'youtube' && (
        <Checkbox
          label={c.madeForKids}
          checked={draft.madeForKids}
          onChange={(madeForKids) => onChange({ madeForKids })}
        />
      )}
    </div>
  );
}
