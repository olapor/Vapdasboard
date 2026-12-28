import { duplicateProject } from '@framecut/core';
import type { Asset, ProjectDocument } from '@framecut/core';
import type { CloudRepository } from '@/data/cloud-client';
import type { CloudLink, CloudLinks } from '@/data/cloud-links';
import type { CloudProject } from '@/data/cloud-types';
import { holdEditingLock } from '@/data/media-store';
import type { MediaRecord, MediaStore } from '@/data/media-store';
import { RevisionConflictError } from '@/data/project-repository';
import type { ProjectRepository } from '@/data/project-repository';

export type CloudStatus =
  /** No está en la nube. */
  | { kind: 'local' }
  | { kind: 'synced' }
  /** Cambios de aquí que faltan por subir. */
  | { kind: 'pending' }
  | { kind: 'working'; direction: 'up' | 'down'; progress: number }
  /** Subido. El servidor está comprobando los archivos. */
  | { kind: 'checking' }
  /** Cambió en otro dispositivo, y aquí no. */
  | { kind: 'newer' }
  /** Cambió en los dos sitios. */
  | { kind: 'conflict' }
  /** El proyecto está, pero estos archivos no: rechazados por el servidor, o que ya no hay de dónde sacar. */
  | { kind: 'incomplete'; rejected: string[]; missing: string[] }
  | { kind: 'error'; code: string };

export interface SyncDependencies {
  accountId: string;
  local: ProjectRepository;
  media: MediaStore;
  cloud: CloudRepository;
  links: CloudLinks;
  /** Miniatura y onda de un archivo descargado: no viajan, se rehacen aquí. */
  describe: (file: File) => Promise<Pick<MediaRecord, 'thumbnail' | 'peaks'>>;
  /** Dos pestañas no sincronizan a la vez el mismo proyecto. */
  exclusive: <T>(projectId: string, task: () => Promise<T>) => Promise<T>;
}

type Report = (status: CloudStatus) => void;

export function compare(
  link: CloudLink | undefined,
  localRevision: number,
  remote: CloudProject | undefined,
): 'local' | 'synced' | 'pending' | 'newer' | 'conflict' {
  if (!remote) return 'local';
  // Sin historia común no se puede saber cuál es la buena.
  if (!link || link.cloudCreatedAt !== remote.createdAt) return 'conflict';
  const changedHere = link.localRevision !== localRevision;
  const changedThere = link.cloudRevision !== remote.revision;
  if (changedHere && changedThere) return 'conflict';
  if (changedThere) return 'newer';
  return changedHere ? 'pending' : 'synced';
}

/**
 * Lleva proyectos entre este dispositivo y la nube. La regla que manda: nada de lo que hay en un lado se
 * pierde por lo que hay en el otro. Solo se escribe sobre una versión que ya estaba en ambos.
 */
export function createCloudSync(dependencies: SyncDependencies) {
  const { accountId, local, media, cloud, links, describe, exclusive } = dependencies;

  const loadLocal = async (id: string) => {
    const result = await local.load(id);
    if (result.status !== 'ok') throw new Error(`No se puede leer el proyecto ${id}`);
    return result;
  };
  const loadCloud = async (id: string) => {
    const result = await cloud.load(id);
    if (result.status !== 'ok') throw new Error(`No se puede leer de la nube el proyecto ${id}`);
    return result;
  };
  const findRemote = async (id: string) =>
    (await cloud.list()).find((project) => project.id === id);
  const saveLink = async (
    remote: CloudProject,
    localRevision: number,
    cloudRevision: number,
    complete = false,
  ) => {
    const link: CloudLink = {
      ...{ accountId, projectId: remote.id, localRevision, cloudRevision, complete },
      cloudCreatedAt: remote.createdAt,
    };
    await links.put(link);
    return link;
  };

  /** Sube los archivos que faltan allí y baja los que faltan aquí. */
  async function transferFiles(
    document: ProjectDocument,
    report: Report,
    signal: AbortSignal,
  ): Promise<CloudStatus> {
    const assets = Object.values(document.assets);
    if (assets.length === 0) return { kind: 'synced' };
    const read = async () =>
      new Map((await cloud.files(document.id)).map(({ id, status }) => [id, status]));
    const there = await read();
    const missing: string[] = [];
    const uploads: { asset: Asset; file: Blob }[] = [];
    const downloads: Asset[] = [];
    for (const asset of assets) {
      const status = there.get(asset.id);
      const record = await media.get(asset.id);
      if (status === 'ready' && !record) downloads.push(asset);
      else if (status === undefined || status === 'reserved' || status === 'uploading') {
        if (record) uploads.push({ asset, file: record.file });
        else missing.push(asset.name);
      }
    }

    await download(downloads, report, signal);
    const total = uploads.reduce((sum, { file }) => sum + file.size, 0);
    let before = 0;
    for (const { asset, file } of uploads) {
      const onProgress = (bytes: number) =>
        report({ kind: 'working', direction: 'up', progress: (before + bytes) / total });
      onProgress(0);
      await cloud.upload({
        ...{ projectId: document.id, assetId: asset.id, name: asset.name },
        ...{ file, onProgress, signal },
      });
      before += file.size;
    }

    const after = uploads.length > 0 ? await read() : there;
    const rejected = assets
      .filter(({ id }) => after.get(id) === 'rejected')
      .map(({ name }) => name);
    if (assets.some(({ id }) => after.get(id) === 'processing')) return { kind: 'checking' };
    if (rejected.length + missing.length > 0) return { kind: 'incomplete', rejected, missing };
    return { kind: 'synced' };
  }

  async function download(assets: readonly Asset[], report: Report, signal: AbortSignal) {
    const total = assets.reduce((sum, { bytes }) => sum + bytes, 0);
    let before = 0;
    for (const asset of assets) {
      report({ kind: 'working', direction: 'down', progress: before / total });
      const file = await cloud.download(asset.id, signal);
      if (file.size !== asset.bytes) throw new Error(`Descarga incompleta de ${asset.id}`);
      const extras = await describe(new File([file], asset.name, { type: file.type })).catch(
        (error: unknown) => {
          // Sin miniatura se puede trabajar igual.
          console.error(error);
          return { thumbnail: null, peaks: null };
        },
      );
      await media.put({ id: asset.id, file, ...extras });
      before += asset.bytes;
    }
  }

  async function finish(link: CloudLink, status: CloudStatus): Promise<CloudStatus> {
    const complete = status.kind === 'synced';
    if (complete !== link.complete) await links.put({ ...link, complete });
    return status;
  }

  /** Baja la versión de la nube y la guarda. `expected` es la revisión local que puede sustituir. */
  async function replaceLocal(
    remote: CloudProject,
    expected: number | undefined,
    report: Report,
    signal: AbortSignal,
  ): Promise<CloudStatus> {
    // Mientras el documento no lo mencione, la limpieza vería el archivo como sobrante.
    const release = holdEditingLock();
    try {
      report({ kind: 'working', direction: 'down', progress: 0 });
      const { document, revision } = await loadCloud(remote.id);
      // Los archivos, antes: si la descarga falla, aquí no ha cambiado nada.
      const status = await transferFiles(document, report, signal);
      let localRevision = 1;
      if (expected === undefined) await local.create(document);
      else localRevision = await local.save(document, expected);
      return await finish(await saveLink(remote, localRevision, revision), status);
    } finally {
      release();
    }
  }

  return {
    /** Estado con lo que ya se sabe, sin pedir nada más a la red. */
    async inspect(id: string, projects: readonly CloudProject[]): Promise<CloudStatus> {
      const remote = projects.find((project) => project.id === id);
      const link = await links.get(accountId, id);
      const { revision } = await loadLocal(id);
      const kind = compare(link, revision, remote);
      return kind === 'synced' && !link?.complete ? { kind: 'pending' } : { kind };
    },

    /**
     * Sube lo que haya cambiado aquí. Con `create`, también un proyecto que no estaba. Si la nube tiene
     * algo que este dispositivo no conoce, no toca nada y lo dice.
     */
    sync: (id: string, report: Report, signal: AbortSignal, { create = false } = {}) =>
      exclusive(id, async (): Promise<CloudStatus> => {
        const { document, revision } = await loadLocal(id);
        let remote = await findRemote(id);
        let link = await links.get(accountId, id);
        const state = compare(link, revision, remote);
        const same = async () =>
          isSameDocument(document, (await loadCloud(id)).document) ? remote : undefined;

        if (state === 'newer') return { kind: 'newer' };
        if (state === 'local') {
          if (link) await links.remove(accountId, id);
          if (!create) return { kind: 'local' };
          report({ kind: 'working', direction: 'up', progress: 0 });
          await cloud.create(document);
          remote = await findRemote(id);
          if (!remote) return { kind: 'local' };
          link = await saveLink(remote, revision, 1);
        } else if (state === 'pending' && remote && link) {
          report({ kind: 'working', direction: 'up', progress: 0 });
          try {
            const saved = await cloud.save(document, link.cloudRevision);
            link = await saveLink(remote, revision, saved);
          } catch (error) {
            if (error instanceof RevisionConflictError) return { kind: 'conflict' };
            throw error;
          }
        } else if (state === 'conflict') {
          // Puede que se guardara y se perdiera la respuesta: entonces los dos lados son iguales.
          remote = await same();
          if (!remote) return { kind: 'conflict' };
          link = await saveLink(remote, revision, remote.revision);
        }
        if (!link) return { kind: 'local' };
        return finish(link, await transferFiles(document, report, signal));
      }),

    /** Trae la versión de la nube. Solo sustituye a la de aquí si no ha cambiado desde la última vez. */
    pull: (id: string, report: Report, signal: AbortSignal) =>
      exclusive(id, async (): Promise<CloudStatus> => {
        const remote = await findRemote(id);
        if (!remote) return { kind: 'local' };
        const here = await local.load(id);
        if (here.status === 'not-found') return replaceLocal(remote, undefined, report, signal);
        if (here.status !== 'ok') return { kind: 'conflict' };
        const kind = compare(await links.get(accountId, id), here.revision, remote);
        if (kind !== 'newer') return { kind };
        try {
          return await replaceLocal(remote, here.revision, report, signal);
        } catch (error) {
          if (error instanceof RevisionConflictError) return { kind: 'conflict' };
          throw error;
        }
      }),

    /** Salida de un conflicto: lo de aquí se guarda como otro proyecto y después se trae lo de la nube. */
    keepBoth: (
      id: string,
      copyName: (name: string) => string,
      report: Report,
      signal: AbortSignal,
    ) =>
      exclusive(id, async (): Promise<CloudStatus> => {
        const remote = await findRemote(id);
        if (!remote) return { kind: 'local' };
        const { document, revision } = await loadLocal(id);
        const context = { createId: () => crypto.randomUUID(), now: new Date() };
        await local.create(duplicateProject(document, copyName(document.name), context));
        try {
          return await replaceLocal(remote, revision, report, signal);
        } catch (error) {
          if (error instanceof RevisionConflictError) return { kind: 'conflict' };
          throw error;
        }
      }),

    /** Lo borra de la nube. Aquí sigue igual. */
    detach: (id: string) =>
      exclusive(id, async (): Promise<CloudStatus> => {
        await cloud.remove(id);
        await links.remove(accountId, id);
        return { kind: 'local' };
      }),
  };
}

export type CloudSync = ReturnType<typeof createCloudSync>;

/** La base de datos no conserva el orden de las claves. */
export const isSameDocument = (a: unknown, b: unknown): boolean => canonical(a) === canonical(b);

const canonical = (value: unknown): string =>
  JSON.stringify(value, (_, part: unknown) =>
    typeof part === 'object' && part !== null && !Array.isArray(part)
      ? Object.fromEntries(Object.entries(part).sort(([x], [y]) => (x < y ? -1 : 1)))
      : part,
  );
