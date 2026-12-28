'use client';

import { useActionState } from 'react';
import { SubmitButton } from '@/features/account/form-parts';
import { useMessages } from '@/i18n';
import { requestOrder } from './actions';

interface RequestButtonProps {
  item: string;
  label: string;
  /** Ya lo había pedido. */
  pending?: boolean;
  channel?: boolean;
}

/** Pide algo que todavía se activa a mano. Dice siempre que no se ha cobrado. */
export function RequestButton({ item, label, pending, channel }: RequestButtonProps) {
  const t = useMessages().orders;
  const [state, action] = useActionState(requestOrder, undefined);
  const done = pending === true || state === 'done';
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="item" value={item} />
      {!done && <SubmitButton className="h-12 text-base">{label}</SubmitButton>}
      <p role="status" className={done ? 'rounded-ctl bg-raised p-3 font-medium' : 'text-muted'}>
        {done ? (channel ? t.channelDone : t.done) : channel ? t.channelNote : t.note}
      </p>
      <div role="alert">{state === 'failed' && <p className="text-danger">{t.failed}</p>}</div>
    </form>
  );
}
