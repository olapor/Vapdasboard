import { useEffect, useEffectEvent, useState } from 'react';

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;

/**
 * Acepta archivos soltados en cualquier punto de la ventana. Si no se capturasen fuera del panel, el
 * navegador abriría el archivo y abandonaría el editor.
 */
export function useFileDrop(onFiles: (files: File[]) => void): boolean {
  const [dragging, setDragging] = useState(false);
  const receive = useEffectEvent(onFiles);

  useEffect(() => {
    // `dragenter` y `dragleave` se emiten también al pasar entre elementos hijos.
    let depth = 0;
    const update = (next: number) => {
      depth = next;
      setDragging(depth > 0);
    };
    const listeners: Partial<Record<keyof WindowEventMap, (event: DragEvent) => void>> = {
      dragenter: () => update(depth + 1),
      dragleave: () => update(Math.max(0, depth - 1)),
      dragover: (event) => event.preventDefault(),
      drop: (event) => {
        event.preventDefault();
        update(0);
        receive([...(event.dataTransfer?.files ?? [])]);
      },
    };
    const entries = Object.entries(listeners).map(([type, listener]) => {
      const guarded = (event: Event) => {
        if (hasFiles(event as DragEvent)) listener(event as DragEvent);
      };
      window.addEventListener(type, guarded);
      return [type, guarded] as const;
    });
    return () => {
      for (const [type, listener] of entries) window.removeEventListener(type, listener);
    };
  }, []);

  return dragging;
}
