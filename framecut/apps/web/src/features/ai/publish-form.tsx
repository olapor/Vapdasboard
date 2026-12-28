import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useStore } from 'zustand';
import { AI_PLATFORMS } from '@framecut/cloud/ai-contract';
import type { AiPlatform } from '@framecut/cloud/ai-contract';
import { formatDuration } from '@/features/editor/media/format';
import { useLocale, useMessages } from '@/i18n';
import { IconButton } from '@/ui/icon-button';
import { Segmented } from '@/ui/segmented';
import type { AiLanguage, AiSession } from './ai-session';
import { segmentsOf } from './captions';
import type { Caption } from './captions';
import { LanguageField, Start } from './form-parts';

interface PublishFormProps {
  session: AiSession;
  captions: readonly Caption[];
  left: number;
}

export function PublishForm({ session, captions, left }: PublishFormProps) {
  const t = useMessages().ai;
  const locale = useLocale();
  const written = useStore(session.store, (state) => state.publish);
  const [platform, setPlatform] = useState<AiPlatform>(written?.platform ?? 'youtube');
  const [language, setLanguage] = useState<AiLanguage>(locale);
  return (
    <>
      <Segmented
        label={t.platform}
        value={platform}
        options={AI_PLATFORMS.map((value) => ({ value, label: t.platforms[value] }))}
        onChange={setPlatform}
      />
      <LanguageField value={language} onChange={setLanguage} />
      <LengthNotice captions={captions} />
      <Start
        session={session}
        tool="publish"
        label={written ? t.writeAgain : t.write}
        secondary={written !== undefined}
        uses={1}
        left={left}
        onStart={() => void session.publish(captions, platform, language)}
      />
      {written && <Result {...written} />}
    </>
  );
}

/** Avisa de que no cabe todo: nunca se recorta en silencio. */
export function LengthNotice({ captions }: { captions: readonly Caption[] }) {
  const t = useMessages().ai;
  const { segments, complete } = segmentsOf(captions);
  const last = segments.at(-1);
  if (complete || !last) return null;
  return <p>{t.tooLong(formatDuration(last.end))}</p>;
}

function Result({
  platform,
  result,
}: NonNullable<ReturnType<AiSession['store']['getState']>['publish']>) {
  const t = useMessages().ai;
  // Cada red las pide de una forma: en YouTube van en su casilla, separadas por comas.
  const tags =
    platform === 'youtube' ? result.tags.join(', ') : result.tags.map((tag) => `#${tag}`).join(' ');
  return (
    <section aria-label={t.resultFor(t.platforms[platform])} className="flex flex-col gap-4">
      <h3 className="font-semibold">{t.resultFor(t.platforms[platform])}</h3>
      <div>
        <h4 className="mb-1 text-muted">{t.titles}</h4>
        <ul className="divide-y divide-line rounded-ctl bg-well">
          {result.titles.map((title) => (
            <li key={title}>
              <Copyable text={title} name={title} />
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h4 className="mb-1 text-muted">{t.description}</h4>
        <div className="rounded-ctl bg-well">
          <Copyable text={result.description} name={t.description} />
        </div>
      </div>
      {tags !== '' && (
        <div>
          <h4 className="mb-1 text-muted">{t.tags}</h4>
          <div className="rounded-ctl bg-well">
            <Copyable text={tags} name={t.tags} />
          </div>
        </div>
      )}
    </section>
  );
}

function Copyable({ text, name }: { text: string; name: string }) {
  const t = useMessages().ai;
  const [state, setState] = useState<'copied' | 'failed'>();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
      setTimeout(() => setState(undefined), 2000);
    } catch {
      setState('failed');
    }
  };
  return (
    <div className="flex items-start gap-2 py-1.5 pr-1.5 pl-3">
      <div className="min-w-0 grow py-1">
        <p className="wrap-anywhere whitespace-pre-line select-text">{text}</p>
        <p role="status" className="text-xs text-muted">
          {state && (state === 'copied' ? t.copied : t.copyFailed)}
        </p>
      </div>
      <IconButton label={t.copy(name)} onClick={() => void copy()}>
        {state === 'copied' ? (
          <Check className="size-4" aria-hidden="true" />
        ) : (
          <Copy className="size-4" aria-hidden="true" />
        )}
      </IconButton>
    </div>
  );
}
