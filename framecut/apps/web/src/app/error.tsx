'use client';

import { useEffect } from 'react';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Notice } from '@/ui/notice';

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  const t = useMessages();
  useEffect(() => console.error(error), [error]);
  return (
    <Notice title={t.crash.title} action={<Button onClick={reset}>{t.retry}</Button>}>
      {t.crash.body}
    </Notice>
  );
}
