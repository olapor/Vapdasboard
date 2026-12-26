import type { CSSProperties } from 'react';
import { CopyCheck, Trash2 } from 'lucide-react';
import { transitionTypeSchema } from '@framecut/core';
import type { Clip } from '@framecut/core';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { loadTransitionPictures, STRIP_FRAMES } from '../library/look-pictures';
import { LibraryTile, TILE_GRID } from '../library/library-tile';
import { PanelBody } from '../library/panel-body';
import { imageCuts, setTransitions, targetCut } from '../library/targets';
import type { Cut } from '../library/targets';
import { useLoaded } from '../media/use-loaded';
import { useDocument, useEditor, useSession } from '../session/session-context';
import { removeTransition } from '../timeline/actions';
import { useClipTitle } from '../timeline/clip-title';
import { PanelFrame } from './panel-frame';
import type { PanelProps } from './panel-frame';

export function TransitionsPanel(props: PanelProps) {
  const t = useMessages();
  const session = useSession();
  // La identidad del corte basta para no repintar en cada movimiento del cabezal.
  const cutId = useEditor((state) => targetCut(state)?.from.id);
  const document = useDocument((current) => current);
  const cuts = imageCuts(document);
  const cut = cuts.find(({ from }) => from.id === cutId);
  const current = cut?.track.transitions.find(({ from }) => from === cutId)?.type;
  const pictures = useLoaded(loadTransitionPictures, '');
  return (
    <PanelFrame id="transitions" title={t.library.titles.transitions} {...props}>
      <PanelBody hint={cut ? <CutNote cut={cut} /> : t.library.noCut}>
        {cut && current && (
          <div className="flex shrink-0 flex-wrap gap-2">
            {cuts.length > 1 && (
              <Button variant="secondary" onClick={() => setTransitions(session, cuts, current)}>
                <CopyCheck className="size-4" aria-hidden="true" /> {t.library.everyCut}
              </Button>
            )}
            <Button variant="secondary" onClick={() => removeTransition(session, cut.from.id)}>
              <Trash2 className="size-4" aria-hidden="true" /> {t.transition.remove}
            </Button>
          </div>
        )}
        <ul aria-label={t.library.titles.transitions} className={TILE_GRID}>
          {transitionTypeSchema.options.map((type) => {
            const strip = pictures?.[type];
            return (
              <LibraryTile
                key={type}
                name={t.transition.types[type]}
                pressed={current === type}
                disabled={!cut}
                onPick={() => {
                  if (!cut) return;
                  setTransitions(session, [cut], type);
                  session.select({ kind: 'transition', from: cut.from.id });
                }}
                onDropAt={({ time }) => {
                  const state = session.store.getState();
                  const near = targetCut({ edit: state.edit, selection: null, playhead: time });
                  if (near) setTransitions(session, [near], type);
                }}
              >
                {strip && (
                  <span
                    aria-hidden="true"
                    className="size-full film-strip"
                    style={
                      {
                        '--strip': `url(${strip})`,
                        '--frames': STRIP_FRAMES,
                        // A medio camino, un fundido a negro o a blanco no enseña nada.
                        '--still': type.startsWith('dip-') ? '18.18%' : '45.45%',
                      } as CSSProperties
                    }
                  />
                )}
              </LibraryTile>
            );
          })}
        </ul>
      </PanelBody>
    </PanelFrame>
  );
}

const useTitle = (clip: Clip) => {
  const assets = useDocument((document) => document.assets);
  return useClipTitle(clip, clip.kind === 'media' ? assets[clip.assetId] : undefined);
};

function CutNote({ cut }: { cut: Cut }) {
  const t = useMessages();
  return t.library.appliesToCut(useTitle(cut.from), useTitle(cut.to));
}
