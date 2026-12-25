import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ToggleablePanel = 'media' | 'inspector' | 'timeline';

export const LAYOUT_IDS = { rows: 'framecut-filas', columns: 'framecut-columnas' } as const;

const ALL_VISIBLE = { media: true, inspector: true, timeline: true };

interface WorkspaceState {
  visible: Record<ToggleablePanel, boolean>;
  /** Cambia al restablecer, para volver a montar los paneles con sus tamaños iniciales. */
  resetCount: number;
  toggle: (panel: ToggleablePanel) => void;
  reset: () => void;
}

/** Distribución del escritorio. Es preferencia de este navegador, no parte del proyecto. */
export const useWorkspace = create<WorkspaceState>()(
  persist(
    (set) => ({
      visible: ALL_VISIBLE,
      resetCount: 0,
      toggle: (panel) =>
        set(({ visible }) => ({ visible: { ...visible, [panel]: !visible[panel] } })),
      reset: () => {
        for (const key of Object.keys(localStorage)) {
          if (Object.values(LAYOUT_IDS).some((id) => key.includes(id))) {
            localStorage.removeItem(key);
          }
        }
        set(({ resetCount }) => ({ visible: ALL_VISIBLE, resetCount: resetCount + 1 }));
      },
    }),
    { name: 'framecut-espacio', partialize: ({ visible }) => ({ visible }) },
  ),
);
