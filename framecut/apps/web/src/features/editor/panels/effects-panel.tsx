import { effectTypeSchema, findClip } from '@framecut/core';
import type { Clip } from '@framecut/core';
import { useMessages } from '@/i18n';
import { ValueRow } from '../inspector/value-row';
import { loadEffectPictures } from '../library/look-pictures';
import { LibraryTile, TILE_GRID } from '../library/library-tile';
import { MotionCard } from '../library/motion-card';
import { PanelBody } from '../library/panel-body';
import { TargetNote } from '../library/target-note';
import { toggleEffect } from '../library/targets';
import { useLookTargets } from '../library/use-target';
import { useLoaded } from '../media/use-loaded';
import { useSession } from '../session/session-context';
import { PanelFrame } from './panel-frame';
import type { PanelProps } from './panel-frame';

const anyClip = () => true;

export function EffectsPanel(props: PanelProps) {
  const t = useMessages();
  const session = useSession();
  const { clips, picture } = useLookTargets(anyClip);
  const pictures = useLoaded(loadEffectPictures, picture);
  const onlyText = clips.every((clip) => clip.kind === 'text');
  return (
    <PanelFrame id="effects" title={t.library.titles.effects} {...props}>
      <PanelBody hint={<TargetNote clips={clips} />}>
        {clips.length === 1 && clips[0] && (
          <>
            <MotionCard clip={clips[0]} />
            <Amounts clip={clips[0]} />
          </>
        )}
        <ul aria-label={t.library.titles.effects} className={TILE_GRID}>
          {effectTypeSchema.options
            // Un texto no tiene imagen con la que llenar el fondo.
            .filter((type) => clips.length === 0 || !onlyText || type !== 'backdrop')
            .map((type) => {
              const image = pictures?.[type];
              return (
                <LibraryTile
                  key={type}
                  name={t.clip.effects[type]}
                  pressed={
                    clips.length > 0 &&
                    clips.every((clip) => clip.effects.some((effect) => effect.type === type))
                  }
                  disabled={clips.length === 0}
                  onPick={() => toggleEffect(session, clips, type)}
                  onDropAt={({ clipId }) => {
                    const { document } = session.store.getState().edit;
                    const clip = clipId ? findClip(document, clipId)?.clip : undefined;
                    if (clip) toggleEffect(session, [clip], type);
                  }}
                >
                  {image && (
                    // Una imagen generada aquí mismo: Next no tiene nada que optimizar.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={image} alt="" className="size-full object-cover" draggable={false} />
                  )}
                </LibraryTile>
              );
            })}
        </ul>
      </PanelBody>
    </PanelFrame>
  );
}

/** Intensidad de los que ya tiene, para no tener que ir a buscarla. */
function Amounts({ clip }: { clip: Clip }) {
  const t = useMessages();
  const session = useSession();
  if (clip.effects.length === 0) return null;
  return (
    <div className="flex shrink-0 flex-col gap-2 rounded-ctl bg-raised p-2.5">
      {clip.effects.map(({ type, amount }) => (
        <ValueRow
          key={type}
          label={t.clip.effects[type]}
          value={amount * 100}
          min={0}
          max={100}
          onChange={(value) =>
            session.execute(
              {
                type: 'clips.setEffect',
                payload: { clipId: clip.id, effect: { type, amount: value / 100 } },
              },
              { mergeKey: `${clip.id}-${type}` },
            )
          }
          onCommit={session.closeGesture}
        />
      ))}
    </div>
  );
}
