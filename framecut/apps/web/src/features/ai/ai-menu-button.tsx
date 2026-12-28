'use client';

import { useState } from 'react';
import { WandSparkles } from '@/ui/icons';
import type { Track } from '@framecut/core';
import { useCloudFeatures } from '@/features/account/cloud-features';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Dialog } from '@/ui/dialog';
import { AiPanel, PaidOnly } from './ai-panel';

/** Funciones con IA sobre los subtítulos de una pista. Sin la clave en el servidor, solo cuenta qué hace y en qué planes está. */
export function AiMenuButton({ track }: { track: Track | undefined }) {
  const { open: title } = useMessages().ai;
  const { ai, accounts } = useCloudFeatures();
  const [open, setOpen] = useState(false);
  if (!(ai || accounts) || !track) return null;
  return (
    <>
      <Button variant="secondary" className="w-full" onClick={() => setOpen(true)}>
        <WandSparkles className="size-4" aria-hidden="true" /> {title}
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title={title}>
        {ai ? <AiPanel track={track} onClose={() => setOpen(false)} /> : <PaidOnly />}
      </Dialog>
    </>
  );
}
