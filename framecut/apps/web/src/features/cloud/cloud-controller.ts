import { createStore } from 'zustand/vanilla';
import { MediaError } from '@framecut/engine';
import { mediaStore, projectRepository } from '@/data';
import { CloudRequestError, createCloudRepository } from '@/data/cloud-client';
import { createCloudLinks } from '@/data/cloud-links';
import type { CloudProject } from '@/data/cloud-types';
import { analyzeInWorker } from '@/features/editor/media/analyze-in-worker';
import { createCloudSync } from './sync';
import type { CloudStatus } from './sync';

interface CloudState {
  /** Lo que hay en la nube, o nada si todavía no se ha podido consultar. */
  remote: readonly CloudProject[] | undefined;
  statuses: Readonly<Record<string, CloudStatus>>;
}

const CHECK_INTERVAL_MS = 4000;
/** Unos cinco minutos. Después basta con volver a la página. */
const MAX_CHECKS = 75;

function createController(accountId: string) {
  const cloud = createCloudRepository(accountId);
  const store = createStore<CloudState>(() => ({ remote: undefined, statuses: {} }));
  const never = new AbortController().signal;
  const running = new Map<string, Promise<unknown>>();
  const checks = new Map<string, number>();
  const sync = createCloudSync({
    accountId,
    local: projectRepository,
    media: mediaStore,
    cloud,
    links: createCloudLinks(),
    describe: (file) => analyzeInWorker(file, () => undefined, never),
    exclusive: (id, task) => navigator.locks.request(`framecut-nube:${id}`, task),
  });

  const setStatus = (id: string, status: CloudStatus) =>
    store.setState(({ statuses }) => ({ statuses: { ...statuses, [id]: status } }));

  /** Una operación por proyecto: si se pide otra mientras tanto, espera a la primera. */
  function run(id: string, operation: () => Promise<CloudStatus>): Promise<CloudStatus> {
    const task = (running.get(id) ?? Promise.resolve()).then(async () => {
      try {
        const status = await operation();
        setStatus(id, status);
        if (status.kind === 'checking') checkLater(id);
        else checks.delete(id);
        return status;
      } catch (error) {
        const code = describeFailure(error);
        if (code === 'unknown') console.error(error);
        const failed: CloudStatus = { kind: 'error', code };
        setStatus(id, failed);
        return failed;
      }
    });
    running.set(id, task);
    void task.finally(() => {
      if (running.get(id) === task) running.delete(id);
    });
    return task;
  }

  function checkLater(id: string) {
    const count = (checks.get(id) ?? 0) + 1;
    checks.set(id, count);
    if (count <= MAX_CHECKS) setTimeout(() => void push(id), CHECK_INTERVAL_MS);
  }

  const push = (id: string, options?: { create: boolean }) =>
    run(id, () => sync.sync(id, (status) => setStatus(id, status), never, options));
  const reload = async () => store.setState({ remote: await cloud.list() });

  return {
    store,
    /** Consulta la nube y sube, de uno en uno, lo que quedó pendiente. */
    async refresh(localIds: readonly string[]): Promise<void> {
      try {
        await reload();
      } catch (error) {
        // Sin conexión no se sabe nada nuevo. Se conserva lo que se veía.
        if (describeFailure(error) === 'unknown') console.error(error);
        return;
      }
      const pending: string[] = [];
      for (const id of localIds) {
        if (running.has(id)) continue;
        try {
          const status = await sync.inspect(id, store.getState().remote ?? []);
          const settled = ['local', 'synced', 'newer'].includes(status.kind);
          if (!settled) pending.push(id);
          const before = store.getState().statuses[id]?.kind;
          // Lo que está a medias se vuelve a intentar sin que parpadee su estado.
          if (settled || before === undefined) setStatus(id, status);
        } catch (error) {
          console.error(error);
        }
      }
      for (const id of pending) await push(id);
    },
    push,
    async upload(id: string) {
      await push(id, { create: true });
      await reload().catch(console.error);
    },
    pull: (id: string) => run(id, () => sync.pull(id, (status) => setStatus(id, status), never)),
    keepBoth: (id: string, copyName: (name: string) => string) =>
      run(id, () => sync.keepBoth(id, copyName, (status) => setStatus(id, status), never)),
    async detach(id: string) {
      await run(id, () => sync.detach(id));
      await reload().catch(console.error);
    },
  };
}

function describeFailure(error: unknown): string {
  if (error instanceof CloudRequestError) return error.code;
  return error instanceof MediaError && error.code === 'storage-full' ? 'device_full' : 'unknown';
}

export type CloudController = ReturnType<typeof createController>;

let current: { accountId: string; controller: CloudController } | undefined;

/** Uno por cuenta, compartido entre Proyectos y el editor: una subida sigue al pasar de uno a otro. */
export function cloudController(accountId: string): CloudController {
  if (current?.accountId !== accountId) {
    current = { accountId, controller: createController(accountId) };
  }
  return current.controller;
}
