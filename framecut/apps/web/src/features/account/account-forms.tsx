'use client';

import { useActionState, useState } from 'react';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Dialog } from '@/ui/dialog';
import { deleteAccount, updateName } from './actions';
import type { FormState } from './actions';
import { MAX_DISPLAY_NAME } from './credentials';
import { FormError, SubmitButton, TextField } from './form-parts';

const EMPTY: FormState = {};

export function NameForm({ name }: { name: string }) {
  const t = useMessages();
  const [state, action] = useActionState(updateName, EMPTY);
  return (
    <form action={action} className="flex flex-col gap-4">
      <TextField
        key={name}
        label={t.account.name}
        name="name"
        defaultValue={name}
        autoComplete="name"
        maxLength={MAX_DISPLAY_NAME}
      />
      <FormError code={state.error} />
      {state.done && <p role="status">{t.account.nameSaved}</p>}
      <SubmitButton variant="secondary" className="self-start">
        {t.account.saveName}
      </SubmitButton>
    </form>
  );
}

export function DeleteAccount({ email, password }: { email: string; password: boolean }) {
  const t = useMessages();
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(deleteAccount, EMPTY);
  return (
    <>
      <Button variant="danger" className="self-start" onClick={() => setOpen(true)}>
        {t.account.deleteStart}
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title={t.account.deleteTitle}>
        <form action={action} className="flex flex-col gap-4">
          <p className="text-base text-muted">{t.account.deleteBody}</p>
          <TextField
            label={password ? t.account.deleteWithPassword : t.account.deleteWithEmail(email)}
            name="confirmation"
            type={password ? 'password' : 'text'}
            autoComplete={password ? 'current-password' : 'off'}
          />
          <FormError code={state.error} />
          <SubmitButton variant="danger" className="self-end">
            {t.account.deleteAction}
          </SubmitButton>
        </form>
      </Dialog>
    </>
  );
}
