'use client';

import { useMemo } from 'react';
import { createStore, useStore } from 'zustand';
import { useCloudFeatures } from '@/features/account/cloud-features';
import { useAccountSession } from '@/features/account/session-store';
import { cloudController } from './cloud-controller';
import type { CloudController } from './cloud-controller';
import type { CloudStatus } from './sync';

/** Nada si la nube está apagada o no se ha entrado. */
export function useCloud(): CloudController | undefined {
  const { projects } = useCloudFeatures();
  const session = useAccountSession();
  return projects && session.status === 'signed-in' ? cloudController(session.id) : undefined;
}

export const useCloudStatus = (
  controller: CloudController,
  projectId: string,
): CloudStatus | undefined => useStore(controller.store, ({ statuses }) => statuses[projectId]);

const NOWHERE = createStore<ReturnType<CloudController['store']['getState']>>(() => ({
  remote: undefined,
  statuses: {},
}));

/** Los proyectos de la cuenta que están en la nube. */
export function useCloudIds(controller: CloudController | undefined): ReadonlySet<string> {
  const remote = useStore(controller?.store ?? NOWHERE, (state) => state.remote);
  return useMemo(() => new Set(remote?.map(({ id }) => id)), [remote]);
}
