'use client';

import { useMessages } from '@/i18n';
import { openRecoveryLink } from './actions';
import { SubmitButton } from './form-parts';

export function RecoveryLinkForm() {
  const t = useMessages().account;
  return (
    <form
      action={(form) => {
        form.set('token', location.hash.slice(1));
        return openRecoveryLink(form);
      }}
    >
      <SubmitButton className="h-14 w-full text-base">{t.openRecoveryLink}</SubmitButton>
    </form>
  );
}
