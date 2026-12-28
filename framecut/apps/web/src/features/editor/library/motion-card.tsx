import { FLICKS_PER_SECOND, textAnimationTypeSchema } from '@framecut/core';
import type { Clip } from '@framecut/core';
import { useMessages } from '@/i18n';
import { Choices } from '@/ui/choices';
import { useSession } from '../session/session-context';
import { setSlowZoom, slowZoomOf } from './slow-zoom';

const TYPES = textAnimationTypeSchema.options.filter((type) => type !== 'type');

/** Entrada y salida de una imagen o un vídeo, a un toque de donde se añade. */
export function MotionCard({ clip }: { clip: Clip }) {
  const t = useMessages();
  const session = useSession();
  if (clip.kind !== 'media') return null;
  return (
    <div role="group" aria-label={t.library.motion} className="flex shrink-0 flex-col gap-3">
      <Edge clip={clip} edge="in" />
      <Edge clip={clip} edge="out" />
      <Choices
        label={t.library.slowZoom.label}
        value={slowZoomOf(clip) ?? 'none'}
        options={(['none', 'closer', 'further'] as const).map((value) => ({
          value,
          label: t.library.slowZoom[value],
        }))}
        onChange={(value) => setSlowZoom(session, clip, value === 'none' ? null : value)}
      />
    </div>
  );
}

function Edge({ clip, edge }: { clip: Clip; edge: 'in' | 'out' }) {
  const t = useMessages();
  const session = useSession();
  const labels = t.text.animation;
  const current = clip.animation[edge];
  return (
    <Choices
      label={labels[edge]}
      value={current?.type ?? 'none'}
      options={[
        { value: 'none', label: labels.none },
        ...TYPES.map((type) => ({
          value: type,
          label: edge === 'out' && type === 'fade' ? labels.outFade : labels.types[type],
        })),
      ]}
      onChange={(type) => {
        const duration = current?.duration ?? FLICKS_PER_SECOND / 2;
        session.execute({
          type: 'clips.setTextAnimation',
          payload: {
            clipId: clip.id,
            edge,
            animation: type === 'none' ? null : { type, duration },
          },
        });
      }}
    />
  );
}
