import { createContext, use } from 'react';
import { useStore } from 'zustand';
import type { ProjectDocument } from '@framecut/core';
import type { EditorSession, EditorState } from './editor-session';

export const SessionContext = createContext<EditorSession | null>(null);

export function useSession(): EditorSession {
  const session = use(SessionContext);
  if (!session) throw new Error('useSession fuera de un editor abierto');
  return session;
}

/** Suscripción selectiva: el componente solo se repinta si cambia lo seleccionado. */
export function useEditor<T>(selector: (state: EditorState) => T): T {
  return useStore(useSession().store, selector);
}

/** Como `useDocument`, pero refleja el arrastre en curso. */
export function useVisibleDocument<T>(selector: (document: ProjectDocument) => T): T {
  return useEditor((state) => selector(state.preview ?? state.edit.document));
}

export function useDocument<T>(selector: (document: ProjectDocument) => T): T {
  return useEditor((state) => selector(state.edit.document));
}
