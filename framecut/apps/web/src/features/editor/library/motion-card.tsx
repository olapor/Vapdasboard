import { FLICKS_PER_SECOND, textAnimationTypeSchema } from '@framecut/core';
import type { Clip } from '@framecut/core';
import { useMessages } from '@/i18n';
import { Field } from '@/ui/field';
import { useSession } from '../session/session-context';
import { setSlowZoom, slowZoomOf } from './slow-zoom';

const TYPES = textAnimationTypeSchema.options.filter((type) => type !== 'type');

/** Entrada y salida de una imagen o un vídeo, a un toque de donde se añade. */
export function MotionCard({ clip }: { clip: Clip }) {
  const t = useMessages();
  const session = useSession();
  if (clip.kind !== 'media') return null;
  return (
    <div role="group" aria-label={t.library.motion} className="grid shrink-0 grid-cols-2 gap-2">
      <Edge clip={clip} edge="in" />
      <Edge clip={clip} edge="out" />
      <Field label={t.library.slowZoom.label}>
        {(id) => (
          <select
            id={id}
            className="field"
            value={slowZoomOf(clip) ?? ''}
            onChange={({ target: { value } }) =>
              setSlowZoom(session, clip, value === 'closer' || value === 'further' ? value : null)
            }
          >
            <option value="">{t.library.slowZoom.none}</option>
            <option value="closer">{t.library.slowZoom.closer}</option>
            <option value="further">{t.library.slowZoom.further}</option>
          </select>
        )}
      </Field>
    </div>
  );
}

function Edge({ clip, edge }: { clip: Clip; edge: 'in' | 'out' }) {
  const t = useMessages();
  const session = useSession();
  const labels = t.text.animation;
  const current = clip.animation[edge];
  return (
    <Field label={labels[edge]}>
      {(id) => (
        <select
          id={id}
          className="field"
          value={current?.type ?? ''}
          onChange={(event) => {
            const type = TYPES.find((name) => name === event.target.value);
            const duration = current?.duration ?? FLICKS_PER_SECOND / 2;
            session.execute({
              type: 'clips.setTextAnimation',
              payload: { clipId: clip.id, edge, animation: type ? { type, duration } : null },
            });
          }}
        >
          <option value="">{labels.none}</option>
          {TYPES.map((type) => (
            <option key={type} value={type}>
              {edge === 'out' && type === 'fade' ? labels.outFade : labels.types[type]}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
