import { useRef, useState } from 'react';
import { MAX_LUTS, parseCube } from '@framecut/core';
import type { Clip, CubeProblem } from '@framecut/core';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { cx } from '@/ui/cx';
import { IconButton } from '@/ui/icon-button';
import { Plus, X } from '@/ui/icons';
import { ValueRow } from '../inspector/value-row';
import { runTogether } from '../library/targets';
import { useDocument, useSession } from '../session/session-context';
import { createId } from '../timeline/actions';

/** Un `.cube` de 65 puntos escrito con muchos decimales no llega a esto. */
const MAX_BYTES = 20 * 1024 ** 2;

/** Tablas de color propias: se importan al proyecto y se ponen en los clips. */
export function LutControls({ clips }: { clips: readonly Clip[] }) {
  const t = useMessages().library.luts;
  const session = useSession();
  const luts = useDocument((document) => document.luts) ?? [];
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<CubeProblem | 'full'>();
  const shared = clips[0]?.lut;
  const current = clips.every(({ lut }) => lut?.id === shared?.id) ? shared : undefined;

  const read = async (file: File) => {
    if (luts.length >= MAX_LUTS) return setProblem('full');
    const lut = file.size > MAX_BYTES ? 'invalid' : parseCube(await file.text());
    if (typeof lut === 'string') return setProblem(lut);
    setProblem(undefined);
    const id = createId();
    const name = file.name.replace(/\.cube$/i, '').slice(0, 120) || t.title;
    runTogether(session, [
      { type: 'luts.add', payload: { id, name, ...lut } },
      ...clips.map((clip) => ({
        type: 'clips.setLut' as const,
        payload: { clipId: clip.id, lut: { id, amount: 1 } },
      })),
    ]);
  };
  const toggle = (id: string) =>
    runTogether(
      session,
      clips.map((clip) => ({
        type: 'clips.setLut',
        payload: { clipId: clip.id, lut: current?.id === id ? null : { id, amount: 1 } },
      })),
    );

  return (
    <div className="flex flex-col gap-2">
      <input
        ref={input}
        type="file"
        accept=".cube"
        aria-label={t.import}
        className="sr-only"
        tabIndex={-1}
        onChange={({ currentTarget }) => {
          const [file] = currentTarget.files ?? [];
          currentTarget.value = '';
          if (file) void read(file);
        }}
      />
      <Button variant="secondary" className="self-start" onClick={() => input.current?.click()}>
        <Plus className="size-4" aria-hidden="true" /> {t.import}
      </Button>
      {problem && (
        <p role="alert" className="text-danger">
          {t.problems[problem]}
        </p>
      )}
      {luts.length > 0 && (
        <ul aria-label={t.title} className="flex flex-wrap gap-2">
          {luts.map(({ id, name }) => (
            <li
              key={id}
              className={cx(
                'flex max-w-full items-center rounded-ctl bg-raised',
                current?.id === id && 'outline-2 outline-edge',
              )}
            >
              <button
                type="button"
                aria-label={t.use(name)}
                aria-pressed={current?.id === id}
                disabled={clips.length === 0}
                onClick={() => toggle(id)}
                className="min-h-9 truncate pl-3 disabled:opacity-50 pointer-coarse:min-h-11"
              >
                {name}
              </button>
              <IconButton
                label={t.remove(name)}
                onClick={() => session.execute({ type: 'luts.remove', payload: { id } })}
              >
                <X className="size-4" aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      {current && (
        <ValueRow
          label={t.amount}
          value={current.amount * 100}
          min={0}
          max={100}
          onChange={(value) => {
            for (const clip of clips) {
              session.execute(
                {
                  type: 'clips.setLut',
                  payload: { clipId: clip.id, lut: { id: current.id, amount: value / 100 } },
                },
                { mergeKey: `lut-${current.id}` },
              );
            }
          }}
          onCommit={session.closeGesture}
        />
      )}
    </div>
  );
}
