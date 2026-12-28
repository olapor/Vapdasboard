import { useStore } from 'zustand';
import { AI_LANGUAGES } from '@framecut/cloud/ai-contract';
import { useLocale, useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Field } from '@/ui/field';
import type { AiLanguage, AiSession, AiTool } from './ai-session';

export function LanguageField(props: {
  value: AiLanguage;
  onChange: (language: AiLanguage) => void;
}) {
  const t = useMessages();
  const locale = useLocale();
  const names = new Intl.DisplayNames(locale, { type: 'language' });
  const options = AI_LANGUAGES.map((code) => ({ code, name: names.of(code) ?? code })).sort(
    (a, b) => a.name.localeCompare(b.name, locale),
  );
  return (
    <Field label={t.ai.language}>
      {(id) => (
        <select
          id={id}
          className="field"
          value={props.value}
          onChange={(event) => props.onChange(event.target.value as AiLanguage)}
        >
          {options.map(({ code, name }) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

interface StartProps {
  session: AiSession;
  tool: AiTool;
  label: string;
  /** Usos que gasta y usos que quedan. */
  uses: number;
  left: number;
  secondary?: boolean;
  onStart: () => void;
}

/** El botón que gasta usos, con lo que gasta, lo que está pasando y lo que ha fallado. */
export function Start({ session, tool, label, uses, left, secondary, onStart }: StartProps) {
  const t = useMessages().ai;
  const busy = useStore(session.store, (state) => state.busy);
  const error = useStore(session.store, (state) => state.error);
  const failure = error?.tool === tool ? error.code : undefined;
  const missing = uses > left;
  return (
    <div>
      {/* Siempre presentes: un lector de pantalla solo anuncia lo que cambia dentro. */}
      <div role="alert">
        {failure && (
          <p className="mb-2 text-danger">
            {Object.hasOwn(t.errors, failure)
              ? t.errors[failure as keyof typeof t.errors]
              : t.errors.unknown}
          </p>
        )}
      </div>
      <div role="status">{busy && <p className="mb-2">{t.working}</p>}</div>
      {busy ? (
        <div className="flex flex-col gap-2">
          <p className="text-muted">{t.stopNote}</p>
          <Button variant="secondary" className="self-end" onClick={session.cancel}>
            {t.stop}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
          <p className="text-muted">{missing ? t.notEnough : t.cost(uses)}</p>
          <Button
            variant={secondary ? 'secondary' : 'primary'}
            disabled={missing}
            onClick={onStart}
          >
            {label}
          </Button>
        </div>
      )}
    </div>
  );
}
