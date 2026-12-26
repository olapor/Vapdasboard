import { useEffect } from 'react';

/** Guarda la aplicación en el dispositivo para que se abra sin conexión. */
export function useServiceWorker(): void {
  useEffect(() => {
    // En desarrollo serviría código antiguo.
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch(console.error);
  }, []);
}

/** Las páginas guardadas llevan el idioma incluido: al cambiarlo hay que volver a guardarlas. */
export function refreshOfflinePages(): void {
  if ('serviceWorker' in navigator) navigator.serviceWorker.controller?.postMessage('paginas');
}
