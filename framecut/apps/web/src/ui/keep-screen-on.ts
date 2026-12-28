/** Evita que la pantalla se apague, y con ella lo que esté en marcha en un móvil. */
export function keepScreenOn(): () => void {
  if (!('wakeLock' in navigator)) return () => undefined;
  let released = false;
  let lock: WakeLockSentinel | undefined;
  const request = async () => {
    if (document.visibilityState !== 'visible') return;
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      if (released) await sentinel.release();
      else lock = sentinel;
    } catch {
      // Con poca batería el sistema puede negarse. Se sigue igual.
    }
  };
  // El sistema lo suelta al ocultar la página.
  document.addEventListener('visibilitychange', request);
  void request();
  return () => {
    released = true;
    document.removeEventListener('visibilitychange', request);
    void lock?.release();
  };
}
