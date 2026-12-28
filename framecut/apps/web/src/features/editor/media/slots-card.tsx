import { useState } from 'react';
import { FolderOpen, ImagePlus } from '@/ui/icons';
import type { ProjectDocument } from '@framecut/core';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { pickFiles } from '@/ui/pick-files';
import { useDocument, useSession } from '../session/session-context';
import { acceptedFiles, replaceWithFiles } from '../timeline/replace-media';
import { formatDuration } from './format';

/** Clips que siguen siendo un hueco, en el orden en que se ven. */
export const emptySlots = ({ tracks, assets }: ProjectDocument) =>
  tracks
    .flatMap((track) => (track.locked ? [] : track.clips))
    .flatMap((clip) => {
      const asset = clip.kind === 'media' ? assets[clip.assetId] : undefined;
      const slot = asset?.kind === 'image' && asset.element?.kind === 'slot';
      return slot ? [{ clip, name: asset.name }] : [];
    })
    .sort((a, b) => a.clip.start - b.clip.start);

/** Huecos de una plantilla por rellenar. Desaparece cuando no queda ninguno. */
export function SlotsCard() {
  const t = useMessages();
  const session = useSession();
  const document = useDocument((current) => current);
  const [short, setShort] = useState<string[]>([]);
  const slots = emptySlots(document);

  const fill = async (clipIds: string[]) => {
    setShort([]);
    const files = await pickFiles({ accept: acceptedFiles('video'), multiple: clipIds.length > 1 });
    setShort((await replaceWithFiles(session, clipIds, files)).short);
  };

  return (
    <>
      {slots.length > 0 && (
        <section
          aria-label={t.slots.title}
          className="flex shrink-0 flex-col gap-2.5 rounded-ctl bg-raised p-3"
        >
          <h3 className="font-semibold">{t.slots.title}</h3>
          <p className="text-muted">{t.slots.hint}</p>
          <Button
            className="self-start"
            onClick={() => void fill(slots.map(({ clip }) => clip.id))}
          >
            <FolderOpen className="size-4" aria-hidden="true" /> {t.slots.fill}
          </Button>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-1.5">
            {slots.map(({ clip, name }) => {
              const seconds = formatDuration(clip.duration);
              return (
                <li key={clip.id}>
                  <button
                    type="button"
                    onClick={() => void fill([clip.id])}
                    className="flex min-h-9 w-full items-center gap-2 rounded-ctl bg-panel px-2.5 text-left hover:bg-hover pointer-coarse:min-h-11"
                  >
                    <ImagePlus className="size-4 shrink-0 text-edge" aria-hidden="true" />
                    <span className="sr-only">{t.slots.choose}</span>
                    <span className="min-w-0 grow truncate">{name}</span>
                    <span className="text-xs text-muted tabular-nums">{seconds}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {short.map((name) => (
        <p key={name} role="status" className="shrink-0 text-muted">
          {t.slots.short(name)}
        </p>
      ))}
    </>
  );
}
