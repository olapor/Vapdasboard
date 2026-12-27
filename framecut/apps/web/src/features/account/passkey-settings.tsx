import { getLocale, getMessages } from '@/i18n/server';
import { sessionClient } from '@/server/session';
import { SubmitButton } from './form-parts';
import { removePasskey } from './passkey-actions';
import { AddPasskey } from './passkey-ui';

/** Dispositivos que pueden entrar con la cara o la huella. */
export async function PasskeySettings() {
  const [t, locale] = await Promise.all([getMessages(), getLocale()]);
  const { data } = await (await sessionClient()).auth.passkey.list();
  const day = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted">{t.account.key.body}</p>
      {(data ?? []).map(({ id, friendly_name: name, created_at: created }) => (
        <form
          key={id}
          action={removePasskey}
          className="flex items-center justify-between gap-3 border-b border-line pb-3"
        >
          <input type="hidden" name="id" value={id} />
          <span>
            <span className="block font-medium">{name ?? t.account.key.unnamed}</span>
            <span className="text-muted">{day.format(new Date(created))}</span>
          </span>
          <SubmitButton variant="secondary">{t.account.key.remove}</SubmitButton>
        </form>
      ))}
      <AddPasskey />
    </div>
  );
}
