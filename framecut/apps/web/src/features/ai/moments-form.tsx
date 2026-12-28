import { useState } from 'react';
import { useStore } from 'zustand';
import { projectRepository } from '@/data';
import { formatDuration } from '@/features/editor/media/format';
import { useDocument, useSession } from '@/features/editor/session/session-context';
import { useLocale, useMessages } from '@/i18n';
import { Button, ButtonLink } from '@/ui/button';
import type { AiSession, Moment } from './ai-session';
import type { Caption } from './captions';
import { Start } from './form-parts';
import { LengthNotice } from './publish-form';
import { createShort } from './short';

interface MomentsFormProps {
  session: AiSession;
  captions: readonly Caption[];
  left: number;
}

export function MomentsForm({ session, captions, left }: MomentsFormProps) {
  const t = useMessages().ai;
  const locale = useLocale();
  const editor = useSession();
  const moments = useStore(session.store, (state) => state.moments);
  const tracks = useDocument((document) => document.tracks);
  return (
    <>
      <p className="text-muted">{t.newProject}</p>
      <LengthNotice captions={captions} />
      <Start
        session={session}
        tool="moments"
        label={moments ? t.findAgain : t.find}
        secondary={moments !== undefined}
        uses={1}
        left={left}
        onStart={() => {
          const { document } = editor.store.getState().edit;
          void session.findMoments(captions, document.tracks, locale);
        }}
      />
      {moments && (
        <section aria-label={t.found} className="flex flex-col gap-2">
          <h3 className="font-semibold">{t.found}</h3>
          {moments.source !== tracks && <p>{t.stale}</p>}
          <ul className="flex flex-col divide-y divide-line rounded-ctl bg-well px-3">
            {moments.found.map((moment) => (
              <MomentRow key={`${moment.start}-${moment.end}`} session={session} moment={moment} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function MomentRow({ session, moment }: { session: AiSession; moment: Moment }) {
  const t = useMessages().ai;
  const editor = useSession();
  const [state, setState] = useState<'creating' | 'failed'>();
  const { title, reason, start, end, projectId } = moment;

  const create = async () => {
    setState('creating');
    try {
      const short = createShort(editor.store.getState().edit.document, moment, title, {
        createId: () => crypto.randomUUID(),
        now: new Date(),
      });
      if (!short) throw new Error('No queda nada en ese tramo');
      await projectRepository.create(short);
      session.markCreated(moment, short.id);
      setState(undefined);
    } catch (error) {
      console.error(error);
      setState('failed');
    }
  };

  return (
    <li className="flex flex-col gap-1.5 py-3 wrap-anywhere">
      <h4 className="font-medium">{title}</h4>
      <p className="text-muted tabular-nums">
        {t.range(formatDuration(start), formatDuration(end), formatDuration(end - start))}
      </p>
      <p>{reason}</p>
      <div role="alert">
        {state === 'failed' && <p className="text-danger">{t.createFailed}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <p role="status" className="mr-auto text-muted">
          {projectId && t.created}
        </p>
        {projectId ? (
          <ButtonLink
            href={`/editor/${projectId}`}
            prefetch={false}
            aria-label={t.openShortNamed(title)}
          >
            {t.openShort}
          </ButtonLink>
        ) : (
          <Button
            variant="secondary"
            disabled={state === 'creating'}
            aria-label={t.createShortNamed(title)}
            onClick={() => void create()}
          >
            {t.createShort}
          </Button>
        )}
      </div>
    </li>
  );
}
