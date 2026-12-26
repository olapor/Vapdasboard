import { Trash2 } from 'lucide-react';
import type { Asset, Clip, Track } from '@framecut/core';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import {
  AudioSection,
  ColorSection,
  EffectsSection,
  TimeSection,
  TransformSection,
} from '../inspector/clip-sections';
import { HighlightSection } from '../inspector/highlight-section';
import { TextSection } from '../inspector/text-section';
import { useSession } from '../session/session-context';
import { removeSelected } from './actions';
import { useClipTitle } from './clip-title';

interface ClipInspectorProps {
  clip: Clip;
  track: Track;
  /** Ausente en los clips de texto. */
  asset: Asset | undefined;
}

/** Solo aparecen las secciones que cambian algo en ese tipo de clip. */
export function ClipInspector({ clip, track, asset }: ClipInspectorProps) {
  const t = useMessages();
  const title = useClipTitle(clip, asset);
  const visual = track.kind !== 'audio';
  const audible = asset && asset.kind !== 'image' && asset.audio;
  return (
    <>
      <h3 className="mb-3 truncate text-base font-semibold" title={title}>
        {title}
      </h3>
      {track.locked && <p className="mb-3 text-muted">{t.clip.locked}</p>}
      {clip.kind === 'text' && <TextSection clip={clip} track={track} />}
      {clip.kind === 'text' && <HighlightSection clip={clip} track={track} />}
      <TimeSection clip={clip} track={track} hasSpeed={!!asset && asset.kind !== 'image'} />
      {visual && <TransformSection clip={clip} track={track} />}
      {/* El texto ya elige sus colores. */}
      {visual && clip.kind === 'media' && <ColorSection clip={clip} track={track} />}
      {visual && <EffectsSection clip={clip} track={track} />}
      {clip.kind === 'media' && audible && <AudioSection clip={clip} track={track} />}
      <fieldset
        disabled={track.locked}
        className="-mx-3 border-t border-line px-3 pt-3 disabled:opacity-50"
      >
        <RemoveButton />
      </fieldset>
    </>
  );
}

export function MultiClipInspector({ count }: { count: number }) {
  const t = useMessages();
  return (
    <>
      <h3 className="mb-3 text-base font-semibold">{t.clip.many(count)}</h3>
      <RemoveButton />
    </>
  );
}

function RemoveButton() {
  const t = useMessages();
  const session = useSession();
  return (
    <Button
      variant="secondary"
      className="self-start"
      onClick={() => removeSelected(session, false)}
    >
      <Trash2 className="size-4" aria-hidden="true" /> {t.timeline.remove}
    </Button>
  );
}
