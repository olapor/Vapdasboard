import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProject } from '@framecut/core';
import { RevisionConflictError } from '@/data/project-repository';
import { createAutosaver } from './autosaver';
import type { SaveStatus } from './autosaver';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const doc = (name: string) => createProject({ name }, { createId: () => 'id', now: new Date(0) });

function setup(save = vi.fn((_doc: unknown, revision: number) => Promise.resolve(revision + 1))) {
  const statuses: SaveStatus[] = [];
  const autosaver = createAutosaver({ revision: 1, save, onStatus: (s) => statuses.push(s) });
  return { autosaver, save, statuses };
}

describe('autoguardado', () => {
  it('agrupa cambios seguidos y guarda solo el último', async () => {
    const { autosaver, save, statuses } = setup();
    autosaver.schedule(doc('a'));
    await vi.advanceTimersByTimeAsync(300);
    autosaver.schedule(doc('b'));
    await vi.advanceTimersByTimeAsync(599);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(save.mock.calls).toEqual([[doc('b'), 1]]);
    expect(statuses).toEqual(['pending', 'pending', 'saving', 'saved']);
  });

  it('no solapa guardados: espera al anterior y usa su revisión', async () => {
    const finish: (() => void)[] = [];
    const save = vi.fn(
      (_doc: unknown, revision: number) =>
        new Promise<number>((resolve) => finish.push(() => resolve(revision + 1))),
    );
    const { autosaver, statuses } = setup(save);
    autosaver.schedule(doc('a'));
    const flushed = autosaver.flush();
    autosaver.schedule(doc('b'));
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(1);
    finish[0]?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenLastCalledWith(doc('b'), 2);
    finish[1]?.();
    await flushed;
    expect(statuses.at(-1)).toBe('saved');
  });

  it('tras un error conserva los cambios y permite reintentar', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { autosaver, save, statuses } = setup();
    save.mockRejectedValueOnce(new Error('disco lleno'));
    autosaver.schedule(doc('a'));
    await autosaver.flush();
    expect(statuses.at(-1)).toBe('error');
    await autosaver.flush();
    expect(save).toHaveBeenLastCalledWith(doc('a'), 1);
    expect(statuses.at(-1)).toBe('saved');
    error.mockRestore();
  });

  it('ante un conflicto se detiene por completo', async () => {
    const { autosaver, save, statuses } = setup();
    save.mockRejectedValueOnce(new RevisionConflictError('id'));
    autosaver.schedule(doc('a'));
    await autosaver.flush();
    autosaver.schedule(doc('b'));
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(statuses.at(-1)).toBe('conflict');
  });
});
