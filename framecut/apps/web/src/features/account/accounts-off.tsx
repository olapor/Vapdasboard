import { getMessages } from '@/i18n/server';
import { ButtonLink } from '@/ui/button';
import { Notice } from '@/ui/notice';

/** Sin claves, quien llega aquí por un enlace antiguo encuentra una explicación, no un formulario roto. */
export async function AccountsOff() {
  const t = await getMessages();
  return (
    <Notice title={t.account.offTitle} action={<ButtonLink href="/">{t.goToProjects}</ButtonLink>}>
      {t.account.offBody}
    </Notice>
  );
}
