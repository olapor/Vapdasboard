import { useCallback, useEffect, useState } from 'react';
import { codeOf } from './community-client';

export type Load<T> =
  { status: 'loading' } | { status: 'failed'; code: string } | { status: 'ready'; data: T };

/** Pide algo al aparecer y cuando se diga. `load` tiene que ser siempre la misma función. */
export function useLoad<T>(load: () => Promise<T>) {
  const [state, setState] = useState<Load<T>>({ status: 'loading' });
  const reload = useCallback(
    () =>
      load().then(
        (data) => setState({ status: 'ready', data }),
        (error: unknown) => setState({ status: 'failed', code: codeOf(error) }),
      ),
    [load],
  );
  useEffect(() => {
    void reload();
  }, [reload]);
  /** Vuelve a empezar, sin dejar a la vista lo anterior. */
  const restart = useCallback(() => {
    setState({ status: 'loading' });
    return reload();
  }, [reload]);
  const setData = useCallback(
    (change: (data: T) => T) =>
      setState((current) =>
        current.status === 'ready' ? { status: 'ready', data: change(current.data) } : current,
      ),
    [],
  );
  return { state, reload, restart, setData };
}
