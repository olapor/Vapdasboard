import { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  Download,
  Ellipsis,
  Paintbrush,
  Palette,
  PencilLine,
  Plus,
  Upload,
} from '@/ui/icons';
import { useMessages } from '@/i18n';
import { AiMenuButton } from '@/features/ai/ai-menu-button';
import { Button } from '@/ui/button';
import { Field } from '@/ui/field';
import { IconButton } from '@/ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '@/ui/menu';
import { addCaption, captionTrack, exportCaptions } from '../captions/caption-actions';
import { AutoCaptionsDialog } from '../captions/auto-captions-dialog';
import { AutoCaptionsStatus } from '../captions/auto-captions-status';
import { CaptionRow } from '../captions/caption-row';
import { CaptionStylesDialog } from '../captions/caption-styles-dialog';
import { SubtitleNotice } from '../captions/subtitle-notice';
import { SUBTITLE_TYPES } from '../media/add-files';
import { useDocument, useEditor, useSession } from '../session/session-context';
import { PanelFrame } from './panel-frame';
import type { PanelProps } from './panel-frame';

/** Los textos de una pista en forma de lista, para escribirlos y ajustar sus tiempos seguidos. */
export function CaptionsPanel(props: PanelProps) {
  const t = useMessages();
  const session = useSession();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [auto, setAuto] = useState(false);
  const [styling, setStyling] = useState(false);
  const [chosen, setChosen] = useState<string>();
  /** El recién añadido: hay que esperar a que exista su campo para llevarle el foco. */
  const [added, setAdded] = useState<string>();
  const tracks = useDocument((document) => document.tracks);
  const frameRate = useDocument((document) => document.settings.frameRate);
  const selection = useEditor((state) => state.selection);

  const track = captionTrack({ tracks }, selection, chosen);
  const captions = track?.clips.filter((clip) => clip.kind === 'text') ?? [];
  const textTracks = tracks.filter(({ kind }) => kind === 'text').toReversed();
  const empty = textTracks.every(({ clips }) => clips.length === 0);
  const locked = track?.locked ?? false;
  const model =
    selection?.kind === 'clips' && selection.ids.length === 1
      ? captions.find(({ id }) => id === selection.ids[0])
      : undefined;

  useEffect(() => {
    if (added === undefined) return;
    list.current?.querySelector<HTMLElement>(`[data-caption="${added}"]`)?.focus();
  }, [added]);

  const add = () => {
    const id = addCaption(session, locked ? undefined : track);
    session.select({ kind: 'clips', ids: [id] });
    setAdded(id);
  };

  return (
    <PanelFrame id="captions" title={t.captions.title} {...props}>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={SUBTITLE_TYPES}
        onChange={(event) => {
          void session.subtitles.add([...(event.target.files ?? [])]);
          event.target.value = ''; // Permite volver a elegir el mismo archivo.
        }}
      />
      <CaptionStylesDialog open={styling} onClose={() => setStyling(false)} trackId={track?.id} />
      <AutoCaptionsDialog open={auto} onClose={() => setAuto(false)} />
      {empty ? (
        <div className="flex min-h-0 grow flex-col gap-3 overflow-y-auto px-4 pt-2 pb-4">
          <AutoCard onOpen={() => setAuto(true)} />
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={add}>
              <PencilLine className="size-4" aria-hidden="true" /> {t.captions.write}
            </Button>
            <Button variant="secondary" onClick={() => input.current?.click()}>
              <Upload className="size-4" aria-hidden="true" /> {t.captions.import}
            </Button>
          </div>
          <AutoCaptionsStatus />
          <SubtitleNotice />
        </div>
      ) : (
        <>
          <div className="flex shrink-0 flex-col gap-2 border-b border-line px-4 pt-2 pb-3">
            <Button onClick={() => setAuto(true)}>
              <AudioLines className="size-4" aria-hidden="true" /> {t.captions.auto.open}
            </Button>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                className="grow basis-0"
                disabled={captions.length === 0 || locked}
                onClick={() => setStyling(true)}
              >
                <Palette className="size-4" aria-hidden="true" /> {t.captions.stylesShort}
              </Button>
              <Button variant="secondary" className="grow basis-0" onClick={add}>
                <Plus className="size-4" aria-hidden="true" /> {t.captions.write}
              </Button>
              <Menu>
                <MenuTrigger asChild>
                  <IconButton label={t.captions.more} className="size-9 bg-raised">
                    <Ellipsis className="size-5" aria-hidden="true" />
                  </IconButton>
                </MenuTrigger>
                <MenuContent>
                  <MenuItem
                    disabled={!model || locked}
                    onSelect={() => {
                      if (!model) return;
                      session.execute({
                        type: 'captions.matchStyle',
                        payload: { clipId: model.id },
                      });
                    }}
                  >
                    <Paintbrush className="size-4" aria-hidden="true" /> {t.captions.matchStyle}
                  </MenuItem>
                  {!model && <MenuLabel>{t.captions.matchHint}</MenuLabel>}
                  <MenuSeparator />
                  <MenuItem onSelect={() => input.current?.click()}>
                    <Upload className="size-4" aria-hidden="true" /> {t.captions.import}
                  </MenuItem>
                  <MenuItem
                    disabled={captions.length === 0}
                    onSelect={() => track && exportCaptions(session, track)}
                  >
                    <Download className="size-4" aria-hidden="true" /> {t.captions.export}
                  </MenuItem>
                </MenuContent>
              </Menu>
            </div>
            <AiMenuButton track={track} />
            {textTracks.length > 1 && (
              <Field label={t.captions.track}>
                {(id) => (
                  <select
                    id={id}
                    className="field"
                    value={track?.id}
                    onChange={(event) => {
                      // La selección manda sobre la elección: sin soltarla, no cambiaría de pista.
                      session.select(null);
                      setChosen(event.target.value);
                    }}
                  >
                    {textTracks.map(({ id: trackId, name, clips }) => (
                      <option key={trackId} value={trackId}>
                        {`${name} (${clips.length})`}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
            {locked && <p className="text-muted">{t.clip.locked}</p>}
            <AutoCaptionsStatus />
            <SubtitleNotice />
          </div>
          <div className="min-h-0 grow overflow-y-auto">
            {captions.length === 0 ? (
              <p className="p-4 text-center text-muted">{t.captions.emptyTrack}</p>
            ) : (
              <ul
                ref={list}
                aria-label={t.captions.list}
                className="flex flex-col divide-y divide-line"
              >
                {captions.map((clip, index) => (
                  <CaptionRow
                    key={clip.id}
                    clip={clip}
                    number={index + 1}
                    frameRate={frameRate}
                    locked={locked}
                  />
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </PanelFrame>
  );
}

/** Lo que casi todo el mundo viene a buscar aquí, lo primero y explicado. */
function AutoCard({ onOpen }: { onOpen: () => void }) {
  const t = useMessages();
  return (
    <div className="flex flex-col gap-3 rounded-box bg-track-text p-4 text-on-text-clip">
      <AudioLines className="size-8" aria-hidden="true" />
      <p className="text-base leading-snug font-medium">{t.captions.autoHint}</p>
      <button
        type="button"
        onClick={onOpen}
        className="h-11 rounded-ctl bg-on-text-clip px-4 font-semibold text-ink transition active:scale-97"
      >
        {t.captions.auto.open}
      </button>
    </div>
  );
}
