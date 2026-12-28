import { useEffect, useRef } from 'react';
import { useSession } from '../session/session-context';

/**
 * Coloca el lienzo de la sesión en el panel. El lienzo sobrevive al componente: al cambiar de
 * distribución se traslada, porque no se puede volver a entregar a un Worker.
 */
export function MonitorCanvas() {
  const { playback } = useSession();
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    element.append(playback.canvas);
    const observer = new ResizeObserver(([entry]) => {
      if (entry) playback.setViewport(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      if (playback.canvas.parentElement === element) playback.canvas.remove();
    };
  }, [playback]);
  return <div ref={host} className="size-full" />;
}
