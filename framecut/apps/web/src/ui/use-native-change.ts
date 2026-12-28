import { useEffect, useRef } from 'react';

/**
 * Avisa una sola vez, al terminar de ajustar un control. El evento nativo `change` hace justo eso,
 * pero React lo confunde con `input`, que llega en continuo, así que hay que escucharlo directamente.
 */
export function useNativeChange(onCommit: () => void) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const input = ref.current;
    input?.addEventListener('change', onCommit);
    return () => input?.removeEventListener('change', onCommit);
  }, [onCommit]);
  return ref;
}
