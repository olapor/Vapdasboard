import { useEffect, useEffectEvent, useState } from 'react';

/** `dragover` se repite mientras los archivos siguen encima; Firefox lo hace cada 350 ms. */
const GONE_MS = 800;

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;

/**
 * Acepta archivos soltados en cualquier punto de la ventana. Si no se capturasen fuera del panel, el
 * navegador abriría el archivo y abandonaría el editor.
 */
export function useFileDrop(onFiles: (files: File[]) => void): boolean {
  const [dragging, setDragging] = useState(false);
  const receive = useEffectEvent(onFiles);

  useEffect(() => {
    // No se cuentan entradas y salidas: algunas no llegan nunca y el aviso se quedaría puesto.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = (over: boolean) => {
      clearTimeout(timer);
      if (over) timer = setTimeout(() => setDragging(false), GONE_MS);
      setDragging(over);
    };
    const listeners: Partial<Record<keyof WindowEventMap, (event: DragEvent) => void>> = {
      dragenter: () => update(true),
      dragover: (event) => {
        event.preventDefault();
        update(true);
      },
      dragleave: (event) => {
        if (event.relatedTarget === null) update(false);
      },
      drop: (event) => {
        event.preventDefault();
        update(false);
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
      clearTimeout(timer);
      for (const [type, listener] of entries) window.removeEventListener(type, listener);
    };
  }, []);

  return dragging;
}
