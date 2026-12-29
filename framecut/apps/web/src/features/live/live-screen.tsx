'use client';

import { useEffect, useState } from 'react';
import { JointShell } from '@/features/automation/joint-shell';
import { useLocale, useMessages } from '@/i18n';
import { Button, ButtonLink } from '@/ui/button';
import { Field } from '@/ui/field';
import { IconButton } from '@/ui/icon-button';
import { X } from '@/ui/icons';
import {
  addChannel,
  MAX_CHANNELS,
  removeChannel,
  removePeaks,
  resumeLive,
  setStart,
  useLive,
} from './live-store';
import type { LiveChannel } from './live-store';
import type { Peak } from './peaks';
import { channelName } from './twitch-chat';

export function LiveScreen() {
  const t = useMessages().live;
  const channels = useLive((state) => state.channels);
  useEffect(resumeLive, []);
  return (
    <JointShell title={t.title} intro={t.intro}>
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="flex flex-col gap-3">
          <AddChannel />
          {channels.map((channel) => (
            <ChannelCard key={channel.name} channel={channel} />
          ))}
        </div>
        <Peaks />
      </div>
    </JointShell>
  );
}

function AddChannel() {
  const t = useMessages().live;
  const channels = useLive((state) => state.channels);
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  return (
    <form
      noValidate
      className="flex flex-col gap-3 rounded-box bg-panel p-4 sm:p-5"
      onSubmit={(event) => {
        event.preventDefault();
        const name = channelName(text);
        if (!name) return setError(t.invalid);
        if (channels.some((channel) => channel.name === name)) return setError(t.repeated);
        if (channels.length >= MAX_CHANNELS) return setError(t.full(MAX_CHANNELS));
        addChannel(name);
        setText('');
        setError(undefined);
      }}
    >
      <Field label={t.channel}>
        {(id) => (
          <input
            id={id}
            className="field"
            value={text}
            maxLength={120}
            placeholder={t.placeholder}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            aria-invalid={error !== undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(event) => setText(event.target.value)}
          />
        )}
      </Field>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      <Button type="submit" className="h-12">
        {t.add}
      </Button>
    </form>
  );
}

function ChannelCard({ channel }: { channel: LiveChannel }) {
  const t = useMessages().live;
  const { name, startedAt } = channel;
  const status = useLive((state) => state.status);
  const live = useLive((state) => state.bars[name]);
  const bars = live?.bars ?? [];
  const highest = Math.max(4, ...bars);
  const silent = status === 'listening' && bars.length > 0 && bars.every((count) => count === 0);
  return (
    <section aria-label={name} className="flex flex-col gap-3 rounded-box bg-panel p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="min-w-0 truncate font-wide text-lg font-semibold">
          <a
            href={`https://www.twitch.tv/${name}`}
            target="_blank"
            rel="noreferrer"
            aria-label={t.open(name)}
            className="hover:text-edge"
          >
            {name}
          </a>
        </h2>
        <IconButton label={t.remove(name)} onClick={() => removeChannel(name)}>
          <X className="size-4" aria-hidden="true" />
        </IconButton>
      </div>
      <div aria-hidden="true" className="flex h-20 items-end gap-px">
        {bars.map((count, index) => (
          <span
            key={index}
            className="min-h-0.5 grow rounded-t-[1px] bg-edge"
            style={{ height: `${(count / highest) * 100}%`, opacity: index < 58 ? 0.45 : 1 }}
          />
        ))}
      </div>
      <p className="text-muted tabular-nums">
        {status !== 'listening'
          ? t.status[status]
          : silent
            ? t.quiet
            : t.rate(Math.round(live?.rate ?? 0))}
      </p>
      <Field label={t.start}>
        {(id) => (
          <input
            id={id}
            type="time"
            className="field max-w-40"
            defaultValue={startedAt === undefined ? '' : toTimeInput(startedAt)}
            onChange={(event) => setStart(name, fromTimeInput(event.target.value))}
          />
        )}
      </Field>
      <p className="text-muted">{t.startHint}</p>
    </section>
  );
}

const toTimeInput = (at: number) => {
  const date = new Date(at);
  return [date.getHours(), date.getMinutes()]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
};

/** La última vez que fueron esas horas: un directo que cruza la medianoche empezó ayer. */
function fromTimeInput(text: string): number | undefined {
  const [hours, minutes] = text.split(':').map(Number);
  if (hours === undefined || minutes === undefined || text === '') return undefined;
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  if (date.getTime() > Date.now()) date.setDate(date.getDate() - 1);
  return date.getTime();
}

const clockOf = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds) % 60]
    .map((part, index) => (index === 0 ? String(part) : String(part).padStart(2, '0')))
    .join(':');

function Peaks() {
  const t = useMessages().live;
  const locale = useLocale();
  const { peaks, channels } = useLive();
  const [copied, setCopied] = useState(false);
  const time = new Intl.DateTimeFormat(locale, { timeStyle: 'medium' });
  const ratio = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const place = ({ channel, at }: Peak) => {
    const startedAt = channels.find(({ name }) => name === channel)?.startedAt;
    return startedAt !== undefined && at >= startedAt
      ? t.recording(clockOf((at - startedAt) / 1000))
      : t.at(time.format(at));
  };
  const list = () =>
    peaks
      .toReversed()
      .map((peak) => [peak.channel, place(peak), t.moods[peak.mood], ...peak.words].join(' · '))
      .join('\n');

  return (
    <section aria-labelledby="picos" className="flex flex-col gap-3">
      <div className="flex min-h-11 flex-wrap items-center gap-2">
        <h2 id="picos" className="mr-auto font-wide text-xl font-semibold">
          {t.peaks}
        </h2>
        {peaks.length > 0 && (
          <>
            <Button
              variant="secondary"
              onClick={() => {
                void navigator.clipboard.writeText(list()).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                });
              }}
            >
              {copied ? t.copied : t.copy}
            </Button>
            <Button variant="secondary" onClick={() => removePeaks()}>
              {t.clear}
            </Button>
          </>
        )}
      </div>
      {peaks.length === 0 ? (
        <div className="rounded-box bg-panel p-5">
          <p className="font-semibold">{t.empty}</p>
          <p className="mt-1 text-muted">{t.emptyBody}</p>
        </div>
      ) : (
        <ol aria-live="polite" className="flex flex-col gap-2">
          {peaks.map((peak) => (
            <li key={peak.id} className="flex items-start gap-3 rounded-box bg-panel p-4">
              <div className="min-w-0 grow">
                <p className="text-base font-semibold">
                  {t.moods[peak.mood]}{' '}
                  <span className="font-normal text-muted">{peak.channel}</span>
                </p>
                <p className="tabular-nums">{place(peak)}</p>
                <p className="text-muted">
                  {t.times(ratio.format(peak.rate / Math.max(6, peak.usual)), peak.rate)}
                </p>
                {peak.words.length > 0 && (
                  <p className="mt-1 truncate text-muted">{peak.words.join('  ')}</p>
                )}
              </div>
              <IconButton
                label={t.removePeak(time.format(peak.at))}
                onClick={() => removePeaks([peak.id])}
              >
                <X className="size-4" aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ol>
      )}
      <p className="text-muted">{t.keepOpen}</p>
      <ButtonLink href="/automatizar" variant="secondary" className="self-start">
        {t.create}
      </ButtonLink>
    </section>
  );
}
