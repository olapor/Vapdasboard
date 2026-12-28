import { useEffect, useRef, useState } from 'react';
import { AudioLines, Download, Paintbrush, Palette, Plus, Upload } from 'lucide-react';
import { useMessages } from '@/i18n';
import { AiMenuButton } from '@/features/ai/ai-menu-button';
import { Button } from '@/ui/button';
import { Field } from '@/ui/field';
import { IconButton } from '@/ui/icon-button';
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
        <div className="min-h-0 grow overflow-y-auto p-3">
          <div className="flex min-h-full flex-col items-center justify-center gap-3 p-3 text-center text-balance">
            <p className="font-medium">{t.captions.empty}</p>
            <p className="text-muted">{t.captions.emptyHint}</p>
            <Button onClick={() => input.current?.click()}>
              <Upload className="size-4" aria-hidden="true" /> {t.captions.import}
            </Button>
            <Button variant="secondary" onClick={() => setAuto(true)}>
              <AudioLines className="size-4" aria-hidden="true" /> {t.captions.auto.open}
            </Button>
            <Button variant="secondary" onClick={add}>
              <Plus className="size-4" aria-hidden="true" /> {t.captions.add}
            </Button>
            <AutoCaptionsStatus />
            <SubtitleNotice />
          </div>
        </div>
      ) : (
        <>
          <div className="flex shrink-0 flex-col gap-2 border-b border-line p-2">
            <div className="flex flex-wrap items-center justify-between">
              <Button variant="secondary" className="w-full" onClick={add}>
                <Plus className="size-4" aria-hidden="true" /> {t.captions.add}
              </Button>
              <IconButton
                label={t.captions.styles.title}
                aria-disabled={captions.length === 0 || locked}
                onClick={() => setStyling(captions.length > 0 && !locked)}
              >
                <Palette className="size-4" aria-hidden="true" />
              </IconButton>
              <IconButton
                label={t.captions.matchStyle}
                hint={model ? undefined : t.captions.matchHint}
                aria-disabled={!model || locked}
                onClick={() => {
                  if (!model) return;
                  session.execute({
                    type: 'captions.matchStyle',
                    payload: { clipId: model.id },
                  });
                }}
              >
                <Paintbrush className="size-4" aria-hidden="true" />
              </IconButton>
              <IconButton label={t.captions.auto.open} onClick={() => setAuto(true)}>
                <AudioLines className="size-4" aria-hidden="true" />
              </IconButton>
              <IconButton label={t.captions.import} onClick={() => input.current?.click()}>
                <Upload className="size-4" aria-hidden="true" />
              </IconButton>
              <IconButton
                label={t.captions.export}
                aria-disabled={captions.length === 0}
                onClick={() => {
                  if (track && captions.length > 0) exportCaptions(session, track);
                }}
              >
                <Download className="size-4" aria-hidden="true" />
              </IconButton>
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
