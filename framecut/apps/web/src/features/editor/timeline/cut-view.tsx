import { useState } from 'react';
import { Blend, Plus } from '@/ui/icons';
import { fitTransition, transitionTypes, transitionWindow } from '@framecut/core';
import type { Clip, FrameRate, Track, TransitionType } from '@framecut/core';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/ui/menu';
import { useMediaQuery } from '@/ui/use-media-query';
import { useEditor, useSession, useVisibleDocument } from '../session/session-context';
import { addTransition } from './actions';
import { useClipTitle } from './clip-title';
import { timeToX } from './geometry';
import { toPixels } from './scale';

interface CutViewProps {
  from: Clip;
  to: Clip;
  track: Track;
  frameRate: FrameRate;
}

/** Lo mínimo que debe quedar libre de un clip para poder tocarlo. */
const MIN_TARGET = 24;

const useTitle = (clip: Clip) => {
  const assets = useVisibleDocument((document) => document.assets);
  return useClipTitle(clip, clip.kind === 'media' ? assets[clip.assetId] : undefined);
};

/** Corte entre dos clips que se tocan: permite añadir una transición o seleccionar la que hay. */
export function CutView({ from, to, track, frameRate }: CutViewProps) {
  const t = useMessages();
  const session = useSession();
  const zoom = useEditor((state) => state.zoom);
  const coarse = useMediaQuery('(pointer: coarse)');
  const [open, setOpen] = useState(false);
  const transition = track.transitions.find((item) => item.from === from.id);
  const selected = useEditor(
    ({ selection }) => selection?.kind === 'transition' && selection.from === from.id,
  );
  const isSelected = (clip: Clip) => (state: Parameters<Parameters<typeof useEditor>[0]>[0]) =>
    state.selection?.kind === 'clips' && state.selection.ids.includes(clip.id);
  const fromSelected = useEditor(isSelected(from));
  const toSelected = useEditor(isSelected(to));
  const names = [useTitle(from), useTitle(to)] as const;

  const nameOf = (type: TransitionType) =>
    track.kind === 'audio' ? t.transition.crossfade : t.transition.types[type];

  // Queda siempre dónde tocar cada clip. En los más estrechos no se muestra: basta con acercar la vista.
  const size = coarse ? 44 : 24;
  const narrowest = toPixels(Math.min(from.duration, to.duration), zoom);
  const roomy = narrowest >= (coarse ? size / 2 + MIN_TARGET : size);
  const reach = Math.min(1, Math.max(0.5, (narrowest - MIN_TARGET) / size));
  if (!transition && (!roomy || track.locked || !fitTransition({ from, to }, 1, frameRate))) {
    return null;
  }

  // Con el dedo, el botón se aparta del tirador de recorte del clip seleccionado.
  const shift = !coarse || fromSelected === toSelected ? -0.5 : fromSelected ? reach - 1 : -reach;
  const cutX = timeToX(to.start, zoom);
  const range = transition && transitionWindow(to.start, transition.duration, frameRate);

  /** Con transición, el botón la selecciona. Sin ella, abre la lista de tipos. */
  const activate = (next: boolean) => {
    setOpen(next && !transition);
    if (next && transition) session.select({ kind: 'transition', from: from.id });
  };

  return (
    <>
      {range && (
        <span
          data-transition={transition.type}
          aria-hidden="true"
          className={cx(
            'pointer-events-none absolute inset-y-1 z-11 rounded-[5px] bg-cutting/35 ring-1 ring-cutting ring-inset',
            selected && 'outline-2 -outline-offset-2 outline-edge',
          )}
          style={{ left: timeToX(range.start, zoom), width: toPixels(transition.duration, zoom) }}
        />
      )}
      <Menu open={open} onOpenChange={activate}>
        <MenuTrigger asChild>
          <button
            type="button"
            aria-label={
              transition
                ? t.transition.label(nameOf(transition.type), ...names)
                : t.transition.add(...names)
            }
            aria-haspopup={transition ? undefined : 'menu'}
            aria-expanded={transition ? undefined : open}
            aria-pressed={transition ? selected : undefined}
            // Radix abriría el menú al apoyar el dedo, también al desplazar la timeline.
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => activate(true)}
            // Por encima del clip seleccionado, que va después en el documento. Abajo, para dejar libre
            // la mitad superior del borde, por donde se recorta.
            className="group/cut absolute bottom-0.5 z-12 grid place-items-center -outline-offset-2 pointer-coarse:bottom-1.5"
            style={{ left: cutX + shift * size, width: size, height: size }}
          >
            <span
              className={cx(
                'grid size-5 place-items-center rounded-full border border-well transition-transform group-hover/cut:scale-115 pointer-coarse:size-7',
                selected
                  ? 'bg-edge text-on-edge'
                  : transition
                    ? 'bg-cutting text-well'
                    : 'bg-ink text-well',
              )}
            >
              {transition ? (
                <Blend className="size-3.5" aria-hidden="true" />
              ) : (
                <Plus className="size-3.5" aria-hidden="true" />
              )}
            </span>
          </button>
        </MenuTrigger>
        <MenuContent align="center">
          {transitionTypes(track.kind).map((type) => (
            <MenuItem key={type} onSelect={() => addTransition(session, from.id, type)}>
              {nameOf(type)}
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
    </>
  );
}
