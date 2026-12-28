'use client';

import { useState } from 'react';
import { WandSparkles } from 'lucide-react';
import type { Track } from '@framecut/core';
import { useCloudFeatures } from '@/features/account/cloud-features';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Dialog } from '@/ui/dialog';
import { AiPanel } from './ai-panel';

/** Funciones con IA sobre los subtítulos de una pista. Sin la clave en el servidor, no aparece. */
export function AiMenuButton({ track }: { track: Track | undefined }) {
  const { open: title } = useMessages().ai;
  const { ai } = useCloudFeatures();
  const [open, setOpen] = useState(false);
  if (!ai || !track) return null;
  return (
    <>
      <Button variant="secondary" className="w-full" onClick={() => setOpen(true)}>
        <WandSparkles className="size-4" aria-hidden="true" /> {title}
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title={title}>
        <AiPanel track={track} onClose={() => setOpen(false)} />
      </Dialog>
    </>
  );
}
