import { useState } from 'react';
import { useStore } from 'zustand';
import type { Command, Track } from '@framecut/core';
import { useSession } from '@/features/editor/session/session-context';
import { useLocale, useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Checkbox } from '@/ui/checkbox';
import { Progress } from '@/ui/progress';
import { Segmented } from '@/ui/segmented';
import type { AiLanguage, AiSession, CaptionsJob } from './ai-session';
import { batches, changesIn, rewriteCommand, translationCommands } from './captions';
import type { Caption, Rewrite } from './captions';
import { LanguageField, Start } from './form-parts';

interface CaptionsFormProps {
  session: AiSession;
  captions: readonly Caption[];
  track: Track;
  left: number;
  onClose: () => void;
}

export function CaptionsForm({ session, captions, track, left, onClose }: CaptionsFormProps) {
  const messages = useMessages();
  const t = messages.ai;
  const locale = useLocale();
  const job = useStore(session.store, (state) => state.captions);
  const [mode, setMode] = useState<'fix' | 'translate'>('fix');
  const [language, setLanguage] = useState<AiLanguage>(locale === 'es' ? 'en' : 'es');
  // Lo pedido para otra pista se guarda: aparece al volver a ella.
  if (job?.trackId === track.id) {
    return <Review session={session} job={job} track={track} left={left} onClose={onClose} />;
  }
  const locked = mode === 'fix' && track.locked;
  return (
    <>
      <Segmented
        label={t.mode}
        value={mode}
        options={(['fix', 'translate'] as const).map((value) => ({ value, label: t.modes[value] }))}
        onChange={setMode}
      />
      <p className="text-muted">{mode === 'fix' ? t.fixHint : t.translateHint}</p>
      {mode === 'translate' && <LanguageField value={language} onChange={setLanguage} />}
      {locked ? (
        <p role="alert">{messages.clip.locked}</p>
      ) : (
        <Start
          session={session}
          tool="captions"
          label={mode === 'fix' ? t.fix : t.translate}
          uses={batches(captions).length}
          left={left}
          onStart={() =>
            void session.startCaptions({
              trackId: track.id,
              language: mode === 'fix' ? undefined : language,
              captions,
            })
          }
        />
      )}
    </>
  );
}

interface ReviewProps extends Omit<CaptionsFormProps, 'captions'> {
  job: CaptionsJob;
}

/** Nada cambia en el proyecto hasta que se acepta aquí. */
function Review({ session, job, track, left, onClose }: ReviewProps) {
  const messages = useMessages();
  const t = messages.ai;
  const editor = useSession();
  const busy = useStore(session.store, (state) => state.busy) === 'captions';
  const [rejected, setRejected] = useState<ReadonlySet<string>>(new Set());
  const [hide, setHide] = useState(true);
  const { captions, lines, language } = job;
  const pending = captions.slice(lines.length);
  const translating = language !== undefined;
  const changes = translating
    ? lines.flatMap((text, index): Rewrite[] => {
        const caption = captions[index];
        return caption ? [{ caption, text }] : [];
      })
    : changesIn(captions, lines);
  const accepted = translating
    ? changes
    : changes.filter(({ caption }) => !rejected.has(caption.id));

  const apply = () => {
    const { document } = editor.store.getState().edit;
    const trackId = crypto.randomUUID();
    const commands: Command[] = translating
      ? translationCommands(document, accepted, {
          trackId,
          createId: () => crypto.randomUUID(),
          hide: hide ? track.id : undefined,
        })
      : [rewriteCommand(document, accepted)];
    for (const command of commands) editor.execute(command, { mergeKey: `ai-${trackId}` });
    editor.closeGesture();
    if (translating) {
      // La lista de subtítulos enseña la pista de lo seleccionado.
      const added = editor.store.getState().edit.document.tracks.find(({ id }) => id === trackId)
        ?.clips[0];
      if (added) editor.select({ kind: 'clips', ids: [added.id] });
    }
    session.dropCaptions();
    onClose();
  };

  // Media traducción dejaría parte del vídeo sin subtítulos; media corrección, no.
  const ready = !busy && accepted.length > 0 && !(translating && pending.length > 0);
  const blocked = !translating && track.locked;
  return (
    <>
      {pending.length > 0 && (
        <>
          <Progress
            label={translating ? t.translate : t.fix}
            value={lines.length / captions.length}
            text={t.progress(lines.length, captions.length)}
          />
          <p className="text-muted tabular-nums">{t.progress(lines.length, captions.length)}</p>
          <Start
            session={session}
            tool="captions"
            label={t.resume}
            uses={batches(pending).length}
            left={left}
            onStart={() => void session.continueCaptions()}
          />
        </>
      )}
      {changes.length > 0 && (
        <section aria-label={translating ? t.translated : t.changes(changes.length)}>
          <h3 className="mb-2 font-semibold">
            {translating ? t.translated : t.changes(changes.length)}
          </h3>
          {/* Se puede enfocar para recorrerla con el teclado. */}
          <ul
            tabIndex={0}
            aria-label={translating ? t.translated : t.changes(changes.length)}
            className="max-h-72 divide-y divide-line overflow-y-auto rounded-ctl bg-well px-3"
          >
            {changes.map(({ caption, text }) => (
              <li key={caption.id} className="py-2 wrap-anywhere">
                {translating ? (
                  <p className="whitespace-pre-line">{text}</p>
                ) : (
                  <Checkbox
                    label={text}
                    checked={!rejected.has(caption.id)}
                    onChange={(checked) => {
                      const next = new Set(rejected);
                      if (checked) next.delete(caption.id);
                      else next.add(caption.id);
                      setRejected(next);
                    }}
                  />
                )}
                <p className="text-xs whitespace-pre-line text-muted">
                  {translating ? caption.text : t.before(caption.text)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
      {pending.length === 0 && changes.length === 0 && <p role="status">{t.nothingToFix}</p>}
      {translating && pending.length === 0 && (
        <Checkbox label={t.hideOriginal} checked={hide} onChange={setHide} />
      )}
      {blocked && <p role="alert">{messages.clip.locked}</p>}
      {!busy && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {ready && <p className="mr-auto text-muted">{t.undoHint}</p>}
          <Button variant="secondary" onClick={session.dropCaptions}>
            {t.discard}
          </Button>
          {changes.length > 0 && (
            <Button disabled={!ready || blocked} onClick={apply}>
              {translating ? t.addTranslation : t.applyFixes(accepted.length)}
            </Button>
          )}
        </div>
      )}
    </>
  );
}
