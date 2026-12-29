import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { audioSegments } from '@framecut/core';
import { CAPTION_LENGTHS } from '@framecut/core';
import type { CaptionLength } from '@framecut/core';
import { useLocale, useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Dialog } from '@/ui/dialog';
import { Field } from '@/ui/field';
import { formatBytes } from '../media/format';
import { useDocument, useSession } from '../session/session-context';
import {
  isSpeechModelSaved,
  removeSpeechModel,
  SPEECH_BYTES,
  SPEECH_LANGUAGES,
} from './speech-model';
import type { SpeechLanguage } from './speech-model';
import { isTranscribing } from './transcriber';

interface AutoCaptionsDialogProps {
  open: boolean;
  onClose: () => void;
}

export function AutoCaptionsDialog({ open, onClose }: AutoCaptionsDialogProps) {
  const t = useMessages();
  return (
    <Dialog open={open} onOpenChange={onClose} title={t.captions.auto.open}>
      <Choices onClose={onClose} />
    </Dialog>
  );
}

function Choices({ onClose }: { onClose: () => void }) {
  const { auto } = useMessages().captions;
  const locale = useLocale();
  const { transcriber } = useSession();
  const busy = useStore(transcriber.store, isTranscribing);
  const silent = useDocument((document) => audioSegments(document).length === 0);
  const portrait = useDocument(({ settings }) => settings.height > settings.width);
  const [language, setLanguage] = useState<SpeechLanguage>(locale);
  // En vertical se llevan los de pocas palabras; en horizontal, las frases.
  const [length, setLength] = useState<CaptionLength>(portrait ? 'short' : 'phrases');
  /** `undefined` mientras se mira. */
  const [saved, setSaved] = useState<boolean>();
  useEffect(() => {
    let current = true;
    void isSpeechModelSaved()
      .catch(() => false)
      .then((found) => {
        if (current) setSaved(found);
      });
    return () => {
      current = false;
    };
  }, []);

  const names = new Intl.DisplayNames(locale, { type: 'language' });
  const size = formatBytes(SPEECH_BYTES, locale);
  const problem = busy ? auto.busy : silent ? auto.noSound : undefined;
  return (
    <div className="flex flex-col gap-4">
      <p>{auto.intro}</p>
      <Field label={auto.language}>
        {(id) => (
          <select
            id={id}
            className="field"
            value={language}
            onChange={(event) => setLanguage(event.target.value as SpeechLanguage)}
          >
            {SPEECH_LANGUAGES.map((code) => (
              <option key={code} value={code}>
                {names.of(code)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={auto.length}>
        {(id) => (
          <select
            id={id}
            className="field"
            value={length}
            onChange={(event) => setLength(event.target.value as CaptionLength)}
          >
            {CAPTION_LENGTHS.map((value) => (
              <option key={value} value={value}>
                {auto.lengths[value]}
              </option>
            ))}
          </select>
        )}
      </Field>
      <div className="flex flex-col gap-2 text-muted">
        <p>{auto.privacy}</p>
        {saved !== undefined && <p>{saved ? auto.ready : auto.download(size)}</p>}
        <p>{auto.advice}</p>
      </div>
      {problem && <p role="alert">{problem}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {saved && !busy && (
          <Button
            variant="secondary"
            className="mr-auto"
            onClick={() => void removeSpeechModel().then(() => setSaved(false), console.error)}
          >
            {auto.removeModel(size)}
          </Button>
        )}
        <Button
          disabled={problem !== undefined || saved === undefined}
          onClick={() => {
            transcriber.start(language, length, auto.name);
            onClose();
          }}
        >
          {saved === false ? auto.downloadAndStart(size) : auto.start}
        </Button>
      </div>
    </div>
  );
}
