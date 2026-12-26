'use client';

import { useEffect } from 'react';
import { unstable_isUnrecognizedActionError as isUnrecognizedAction } from 'next/navigation';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Notice } from '@/ui/notice';

const RELOADED_KEY = 'framecut-actualizada';
const RETRY_AFTER = 60_000;

/** La página se abrió con una versión de la web que ya no está publicada. */
const isOutdated = (error: Error) => error.name === 'ChunkLoadError' || isUnrecognizedAction(error);

/** Una vez por minuto: si recargar no lo arregla, se enseña el aviso en vez de entrar en bucle. */
function reloadOnce(): void {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_KEY)) < RETRY_AFTER) return;
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  } catch {
    return; // Sin dónde apuntarlo no se puede evitar el bucle.
  }
  location.reload();
}

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  const t = useMessages();
  const outdated = isOutdated(error);
  useEffect(() => {
    console.error(error);
    if (outdated) reloadOnce();
  }, [error, outdated]);
  return (
    <Notice
      title={outdated ? t.crash.outdated : t.crash.title}
      action={<Button onClick={outdated ? () => location.reload() : reset}>{t.retry}</Button>}
    >
      {outdated ? t.crash.outdatedBody : t.crash.body}
    </Notice>
  );
}
