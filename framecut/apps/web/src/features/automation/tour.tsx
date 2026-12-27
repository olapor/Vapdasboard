'use client';

import { useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { ChartNoAxesColumn, Upload, UsersRound } from 'lucide-react';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { cx } from '@/ui/cx';
import { Dialog } from '@/ui/dialog';
import { RecipePreview } from './recipe-preview';

const KEY = 'framecut-tutorial';
const nothing = () => () => undefined;

function wasSeen(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    // Sin almacenamiento saldría cada vez.
    return true;
  }
}

/** Recorrido de la primera visita. Se puede saltar, y repetir desde el pie. */
export function Tour({ automatic }: { automatic: boolean }) {
  const { tour } = useMessages().automation;
  // En el servidor no se sabe: se da por visto y no parpadea.
  const seen = useSyncExternalStore(nothing, wasSeen, () => true);
  const [open, setOpen] = useState<boolean>();
  const close = () => {
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      // Se cierra igual.
    }
    setOpen(false);
  };
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-9 rounded-ctl text-muted underline underline-offset-4 hover:text-ink pointer-coarse:min-h-11"
      >
        {tour.repeat}
      </button>
      <Dialog open={open ?? (automatic && !seen)} onOpenChange={close} title={tour.title}>
        <Pages onDone={close} />
      </Dialog>
    </>
  );
}

function Pages({ onDone }: { onDone: () => void }) {
  const a = useMessages().automation;
  const [page, setPage] = useState(0);
  const pictures: ReactNode[] = [
    <span key="subir" className="grid size-24 place-items-center rounded-full bg-edge text-on-edge">
      <Upload className="size-10" aria-hidden="true" />
    </span>,
    <RecipePreview key="estilo" preset="talk" words={a.previewWords} />,
    <RecipePreview key="publicar" preset="clips" words={a.previewWords} />,
    <span key="menu" className="flex gap-6 text-edge">
      <ChartNoAxesColumn className="size-16" aria-hidden="true" />
      <UsersRound className="size-16" aria-hidden="true" />
    </span>,
  ];
  const { pages } = a.tour;
  const shown = pages[page];
  const last = page === pages.length - 1;
  return (
    <div className="flex flex-col gap-5 text-center">
      <div className="grid h-48 place-items-center">{pictures[page]}</div>
      <div aria-live="polite" className="min-h-24">
        <p className="text-xl font-semibold text-balance font-wide">{shown?.title}</p>
        <p className="mt-2 text-base text-balance text-muted">{shown?.body}</p>
      </div>
      <p className="sr-only">{a.stepOf(page + 1, pages.length)}</p>
      <div aria-hidden="true" className="flex justify-center gap-2">
        {pages.map(({ title }, index) => (
          <span
            key={title}
            className={cx('h-2 rounded-full', index === page ? 'w-6 bg-edge' : 'w-2 bg-control')}
          />
        ))}
      </div>
      <div className="flex gap-3">
        {!last && (
          <Button
            variant="secondary"
            className="h-12 grow basis-0 rounded-full text-base pointer-coarse:h-12"
            onClick={onDone}
          >
            {a.tour.skip}
          </Button>
        )}
        <Button
          className="h-12 grow basis-0 rounded-full text-base pointer-coarse:h-12"
          onClick={() => (last ? onDone() : setPage(page + 1))}
        >
          {last ? a.tour.done : a.nextPlain}
        </Button>
      </div>
    </div>
  );
}
