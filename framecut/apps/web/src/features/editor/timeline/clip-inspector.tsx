import { Trash2 } from '@/ui/icons';
import type { Asset, Clip, Track } from '@framecut/core';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { AnimationSection } from '../inspector/animation-section';
import {
  AudioSection,
  ColorSection,
  EffectsSection,
  TimeSection,
  TransformSection,
} from '../inspector/clip-sections';
import { HighlightSection } from '../inspector/highlight-section';
import { TextSection } from '../inspector/text-section';
import { InspectorTabs } from '../inspector/inspector-tabs';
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
      <h3 className="mb-3 truncate font-wide text-lg" title={title}>
        {title}
      </h3>
      {track.locked && <p className="mb-3 text-muted">{t.clip.locked}</p>}
      <InspectorTabs
        groups={{
          ...(clip.kind === 'text' && {
            text: (
              <>
                <TextSection clip={clip} track={track} />
                <HighlightSection clip={clip} track={track} />
              </>
            ),
            animation: <AnimationSection clip={clip} track={track} />,
          }),
          ...(visual && { basic: <TransformSection clip={clip} track={track} /> }),
          // El texto ya elige sus colores.
          ...(visual &&
            clip.kind === 'media' && { color: <ColorSection clip={clip} track={track} /> }),
          ...(visual && { effects: <EffectsSection clip={clip} track={track} /> }),
          ...(clip.kind === 'media' &&
            audible && { audio: <AudioSection clip={clip} track={track} /> }),
          speed: (
            <TimeSection clip={clip} track={track} hasSpeed={!!asset && asset.kind !== 'image'} />
          ),
        }}
      />
      <fieldset
        disabled={track.locked}
        className="-mx-4 border-t border-line px-4 pt-4 disabled:opacity-50"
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
      <h3 className="mb-3 font-wide text-lg">{t.clip.many(count)}</h3>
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
