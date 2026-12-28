import { useEffect, useMemo, useState } from 'react';
import { useStore } from 'zustand';
import type { Track } from '@framecut/core';
import { useSession } from '@/features/editor/session/session-context';
import { useLocale, useMessages } from '@/i18n';
import { Button, ButtonLink } from '@/ui/button';
import { Segmented } from '@/ui/segmented';
import type { AiStatus } from './ai-client';
import { aiSessionOf } from './ai-session';
import type { AiTool } from './ai-session';
import { captionsOf } from './captions';
import { CaptionsForm } from './captions-form';
import { MomentsForm } from './moments-form';
import { PublishForm } from './publish-form';

const TOOLS = ['publish', 'captions', 'moments'] as const;

export function AiPanel({ track, onClose }: { track: Track; onClose: () => void }) {
  const t = useMessages();
  const locale = useLocale();
  const session = aiSessionOf(useSession());
  const access = useStore(session.store, (state) => state.access);
  const busy = useStore(session.store, (state) => state.busy);
  // Vuelve a lo que esté en marcha, o a una revisión a medias.
  const [tool, setTool] = useState<AiTool>(
    () => busy ?? (session.store.getState().captions ? 'captions' : 'publish'),
  );
  const captions = useMemo(() => captionsOf(track), [track]);
  useEffect(() => void session.refresh(), [session]);

  if (access === undefined) return <p role="status">{t.ai.checking}</p>;
  if (access === 'failed') {
    return (
      <div className="flex flex-col items-start gap-4">
        <p role="alert">{t.ai.failed}</p>
        <Button variant="secondary" onClick={() => void session.refresh()}>
          {t.retry}
        </Button>
      </div>
    );
  }
  if (access === 'anonymous' || access.limit === 0) {
    return access === 'anonymous' ? <PaidOnly signedOut /> : <PaidOnly status={access} />;
  }

  const number = new Intl.NumberFormat(locale);
  const left = Math.max(0, access.limit - access.used);
  return (
    <div className="flex flex-col gap-4">
      <Segmented
        label={t.ai.tools}
        value={tool}
        options={TOOLS.map((value) => ({ value, label: t.ai.tabs[value] }))}
        onChange={setTool}
      />
      <p>{t.ai.what[tool]}</p>
      {captions.length === 0 ? (
        <p role="alert">{t.ai.noText}</p>
      ) : tool === 'publish' ? (
        <PublishForm session={session} captions={captions} left={left} />
      ) : tool === 'captions' ? (
        <CaptionsForm
          session={session}
          captions={captions}
          track={track}
          left={left}
          onClose={onClose}
        />
      ) : (
        <MomentsForm session={session} captions={captions} left={left} />
      )}
      <div className="flex flex-col gap-1 border-t border-line pt-3 text-muted">
        <p>{t.ai.left(number.format(left), number.format(access.limit))}</p>
        <p>{t.ai.privacy}</p>
        <p>{t.ai.mistakes}</p>
      </div>
    </div>
  );
}

/** Qué hace y que se paga, antes de pedir nada. */
export function PaidOnly({ status, signedOut }: { status?: AiStatus; signedOut?: boolean }) {
  const t = useMessages();
  const number = new Intl.NumberFormat(useLocale());
  return (
    <div className="flex flex-col gap-4">
      <ul className="flex list-disc flex-col gap-1.5 pl-5">
        {TOOLS.map((tool) => (
          <li key={tool}>{t.ai.what[tool]}</li>
        ))}
      </ul>
      <div>
        <p className="font-medium">{status?.plans ? t.ai.paid : t.ai.paid.replace(/:$/, '.')}</p>
        {status?.plans && (
          <ul className="mt-1">
            {status.plans.map(({ id, limit }) => (
              <li key={id}>{t.ai.planUses(t.account.planNames[id], number.format(limit))}</li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex flex-col gap-1 text-muted">
        <p>{t.ai.privacy}</p>
        <p>{t.ai.freeToo}</p>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        {signedOut && (
          <ButtonLink href="/entrar" variant="secondary" prefetch={false}>
            {t.ai.haveAccount}
          </ButtonLink>
        )}
        <ButtonLink href="/planes" prefetch={false}>
          {t.ai.seePlans}
        </ButtonLink>
      </div>
    </div>
  );
}
