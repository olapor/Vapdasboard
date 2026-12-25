import type { Metadata } from 'next';
import { getMessages } from '@/i18n/server';
import { Notice } from '@/ui/notice';
import { ButtonLink } from '@/ui/button';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).notFound.title };
}

export default async function NotFound() {
  const t = await getMessages();
  return (
    <Notice title={t.notFound.title} action={<ButtonLink href="/">{t.goToProjects}</ButtonLink>}>
      {t.notFound.body}
    </Notice>
  );
}
