'use client';

import { useEffect } from 'react';
import { Button } from '@/ui/button';
import { Notice } from '@/ui/notice';

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <Notice
      title="Algo ha fallado en esta pantalla"
      action={<Button onClick={reset}>Volver a intentarlo</Button>}
    >
      Lo que ya estaba guardado sigue en este navegador.
    </Notice>
  );
}
