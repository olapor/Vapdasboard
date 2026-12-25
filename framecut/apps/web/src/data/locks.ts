/** Señala algo en uso a las demás pestañas. Se libera al llamar a lo que devuelve, o al cerrar esta. */
export function holdLock(name: string): () => void {
  let release = () => undefined as void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  void navigator.locks.request(name, { mode: 'shared' }, () => held);
  return () => release();
}
