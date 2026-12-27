import { useState } from 'react';
import { TextField } from '@/features/account/form-parts';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Checkbox } from '@/ui/checkbox';
import { codeOf, join } from './community-client';
import { ErrorText, Rules } from './parts';
import { ALIAS_PATTERN } from './types';
import type { Me } from './types';

/** El alias lo escribe la persona: no se propone ni su nombre ni su correo. */
export function JoinForm({ onJoined }: { onJoined: (me: Me) => void }) {
  const c = useMessages().community;
  const [alias, setAlias] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <form
      className="flex max-w-xl flex-col gap-5 rounded-box bg-panel p-4 sm:p-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (sending) return;
        if (!ALIAS_PATTERN.test(alias.trim())) return setError('invalid_alias');
        if (!accepted) return setError('rules_not_accepted');
        setSending(true);
        setError(undefined);
        join(alias.trim()).then(onJoined, (problem: unknown) => {
          setError(codeOf(problem));
          setSending(false);
        });
      }}
    >
      <div>
        <h2 className="font-wide text-lg font-semibold">{c.join.title}</h2>
        <p className="mt-1 text-base text-muted">{c.join.body}</p>
      </div>
      <TextField
        label={c.join.alias}
        hint={c.join.aliasHint}
        value={alias}
        maxLength={24}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        onChange={(event) => setAlias(event.target.value)}
      />
      <section className="flex flex-col gap-2">
        <h2 className="font-wide text-lg font-semibold">{c.rulesTitle}</h2>
        <Rules />
      </section>
      <Checkbox label={c.join.accept} checked={accepted} onChange={setAccepted} />
      <ErrorText code={error} />
      <Button type="submit" className="self-start" disabled={sending}>
        {c.join.submit}
      </Button>
    </form>
  );
}
