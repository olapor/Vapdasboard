import { memo, useEffect, useRef } from 'react';
import { Trash2 } from '@/ui/icons';
import { clipEnd, formatTimecode, MAX_TEXT_LENGTH, parseTimecode } from '@framecut/core';
import type { FrameRate, TextClip } from '@framecut/core';
import { useMessages } from '@/i18n';
import { CommitInput } from '@/ui/commit-input';
import { cx } from '@/ui/cx';
import { IconButton } from '@/ui/icon-button';
import { useEditor, useSession } from '../session/session-context';

interface CaptionRowProps {
  clip: TextClip;
  number: number;
  frameRate: FrameRate;
  locked: boolean;
}

/** Un subtítulo de la lista. Memorizado: con mil, cambiar uno no debe repintar los demás. */
export const CaptionRow = memo(function CaptionRow({
  clip,
  number,
  frameRate,
  locked,
}: CaptionRowProps) {
  const t = useMessages();
  const session = useSession();
  const row = useRef<HTMLLIElement>(null);
  const current = useEditor(({ playhead }) => clip.start <= playhead && clipEnd(clip) > playhead);
  const playing = useEditor((state) => state.playing);
  const selected = useEditor(
    ({ selection }) => selection?.kind === 'clips' && selection.ids.includes(clip.id),
  );

  useEffect(() => {
    if (current && playing) row.current?.scrollIntoView({ block: 'nearest' });
  }, [current, playing]);

  const commitTime = (edge: 'start' | 'end') => (text: string) => {
    const time = parseTimecode(text, frameRate);
    if (time === undefined) return t.timeline.timecodeError;
    if (edge === 'start' ? time >= clipEnd(clip) : time <= clip.start) return t.captions.orderError;
    session.execute({ type: 'clips.trim', payload: { clipId: clip.id, edge, time } });
    return undefined;
  };
  const timeField = (edge: 'start' | 'end') => (
    <div className="min-w-0">
      <CommitInput
        aria-label={t.captions[edge === 'start' ? 'from' : 'to'](number)}
        className="h-7 w-22 rounded-[6px] bg-transparent px-1.5 text-xs text-muted tabular-nums hover:bg-hover hover:text-ink focus:bg-hover focus:text-ink aria-invalid:text-danger pointer-coarse:h-11 pointer-coarse:w-30"
        value={formatTimecode(edge === 'start' ? clip.start : clipEnd(clip), frameRate)}
        onCommit={commitTime(edge)}
      />
    </div>
  );

  return (
    <li
      ref={row}
      aria-current={current ? 'time' : undefined}
      className={cx(
        // Lo que queda fuera de la vista no se maqueta hasta que hace falta.
        'flex flex-col gap-1.5 border-l-3 py-2 pr-3 pl-3 [contain-intrinsic-size:auto_5.5rem] [content-visibility:auto]',
        current ? 'border-track-text' : 'border-transparent',
        selected && 'bg-raised',
      )}
      onFocus={() => {
        // Editar un subtítulo enseña el fotograma en el que sale.
        if (!selected) session.select({ kind: 'clips', ids: [clip.id] });
        if (!current) session.seek(clip.start);
      }}
    >
      <fieldset disabled={locked} className="contents">
        <div className="flex items-start gap-1.5">
          {timeField('start')}
          {timeField('end')}
          <IconButton
            label={t.captions.remove(number)}
            className="-mr-1 ml-auto"
            onClick={() =>
              session.execute({
                type: 'clips.remove',
                payload: { clipIds: [clip.id], ripple: false },
              })
            }
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </IconButton>
        </div>
        <textarea
          aria-label={t.captions.text(number)}
          data-caption={clip.id}
          rows={Math.max(1, clip.text.content.split('\n').length)}
          maxLength={MAX_TEXT_LENGTH}
          className="field-sizing-content field h-auto resize-none py-1.5 pointer-coarse:h-auto"
          value={clip.text.content}
          onChange={(event) =>
            session.execute(
              {
                type: 'clips.setText',
                payload: { clipId: clip.id, changes: { content: event.target.value } },
              },
              { mergeKey: `${clip.id}-content` },
            )
          }
          onBlur={session.closeGesture}
        />
      </fieldset>
    </li>
  );
});
