import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface MonitorView {
  safeAreas: boolean;
  grid: boolean;
  /** El monitor ocupa toda la ventana. No se conserva al recargar. */
  expanded: boolean;
  toggle: (option: 'safeAreas' | 'grid') => void;
  setExpanded: (expanded: boolean) => void;
}

/** Ayudas para encuadrar. Son preferencia de este navegador: ni se guardan en el proyecto ni se exportan. */
export const useMonitorView = create<MonitorView>()(
  persist(
    (set) => ({
      safeAreas: false,
      grid: false,
      expanded: false,
      toggle: (option) => set((state) => ({ [option]: !state[option] })),
      setExpanded: (expanded) => set({ expanded }),
    }),
    {
      name: 'framecut-monitor',
      partialize: ({ safeAreas, grid }) => ({ safeAreas, grid }),
    },
  ),
);
