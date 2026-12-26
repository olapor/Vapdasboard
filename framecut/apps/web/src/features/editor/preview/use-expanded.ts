import { useEffect } from 'react';
import type { RefObject } from 'react';
import { useMonitorView } from './monitor-view';

/**
 * Entra o sale de pantalla completa. Se amplía la página y no solo el monitor porque los menús y las
 * ayudas se dibujan fuera de él. En iPhone, donde la página no puede, el monitor llena la ventana.
 */
export function toggleExpanded(): void {
  const { expanded, setExpanded } = useMonitorView.getState();
  setExpanded(!expanded);
  if (expanded) {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  } else {
    // Si el navegador lo impide, queda la ventana completa.
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
  }
}

/** Mientras está ampliado, lo que queda detrás no recibe el foco ni existe para un lector de pantalla. */
export function useExpanded(panel: RefObject<HTMLElement | null>): boolean {
  const expanded = useMonitorView((state) => state.expanded);

  useEffect(() => {
    if (!expanded || !panel.current) return;
    const hidden: Element[] = [];
    for (let node: Element = panel.current; node.parentElement && node !== document.body;) {
      for (const sibling of node.parentElement.children) {
        if (sibling === node || sibling.hasAttribute('inert')) continue;
        sibling.setAttribute('inert', '');
        hidden.push(sibling);
      }
      node = node.parentElement;
    }

    const abort = new AbortController();
    const { signal } = abort;
    const { setExpanded } = useMonitorView.getState();
    document.addEventListener(
      'fullscreenchange',
      () => {
        // El navegador sale por su cuenta con Escape o con el gesto de volver.
        if (!document.fullscreenElement) setExpanded(false);
      },
      { signal },
    );
    window.addEventListener(
      'keydown',
      (event) => {
        // Antes se cierra lo que esté abierto encima: un menú, o el texto que se está escribiendo.
        const busy =
          document.querySelector('[role="menu"], [role="dialog"]') !== null ||
          (event.target instanceof Element && event.target.matches('input, textarea'));
        if (event.key !== 'Escape' || busy) return;
        event.preventDefault();
        event.stopPropagation();
        toggleExpanded();
      },
      // Antes que los atajos, que con Escape quitan la selección.
      { signal, capture: true },
    );
    return () => {
      abort.abort();
      for (const element of hidden) element.removeAttribute('inert');
    };
  }, [expanded, panel]);

  // Al cerrar el editor no debe quedar nada ampliado.
  useEffect(
    () => () => {
      if (useMonitorView.getState().expanded) toggleExpanded();
    },
    [],
  );
  return expanded;
}
