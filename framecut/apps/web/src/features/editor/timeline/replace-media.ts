import { findClip } from '@framecut/core';
import type { Asset, Command, MediaClip, ProjectDocument } from '@framecut/core';
import { pickFiles } from '@/ui/pick-files';
import type { EditorSession } from '../session/editor-session';
import { createId, selectedClipIds } from './actions';

const documentOf = (session: EditorSession) => session.store.getState().edit.document;

const mediaClip = (document: ProjectDocument, clipId: string): MediaClip | undefined => {
  const clip = findClip(document, clipId)?.clip;
  return clip?.kind === 'media' ? clip : undefined;
};

/**
 * Pone otro recurso en el sitio de un clip. Si lo que había lo dibujó la aplicación y ya no se usa, se
 * retira de la biblioteca. Devuelve `false` si ese recurso no vale para esa pista.
 */
export function replaceMedia(session: EditorSession, clipId: string, asset: Asset): boolean {
  const document = documentOf(session);
  const previous = mediaClip(document, clipId)?.assetId;
  if (!previous || previous === asset.id) return false;
  const mergeKey = `replace-${createId()}`;
  const run = (command: Command) => session.execute(command, { mergeKey });
  run({ type: 'assets.add', payload: { assets: [asset] } });
  run({ type: 'clips.replaceMedia', payload: { clipId, assetId: asset.id } });
  const next = documentOf(session);
  const replaced = mediaClip(next, clipId)?.assetId === asset.id;
  const old = next.assets[previous];
  const used = next.tracks.some((track) =>
    track.clips.some((clip) => clip.kind === 'media' && clip.assetId === previous),
  );
  if (replaced && !used && old?.kind === 'image' && old.element) {
    run({ type: 'assets.remove', payload: { ids: [previous] } });
  }
  session.closeGesture();
  return replaced;
}

/** Lo que se puede elegir para un clip, según la pista en la que está. */
export const acceptedFiles = (kind: 'video' | 'audio' | 'text') =>
  kind === 'audio' ? 'audio/*,video/*,.m4a,.flac' : 'video/*,image/*,.mkv,.mov';

export interface Replacement {
  /** Los que duraban menos que su sitio. */
  short: string[];
}

/** Importa los archivos y los reparte, en orden, entre los clips. */
export async function replaceWithFiles(
  session: EditorSession,
  clipIds: readonly string[],
  files: readonly File[],
): Promise<Replacement> {
  const short: string[] = [];
  await Promise.all(
    clipIds.flatMap((clipId, index) => {
      const file = files[index];
      if (!file) return [];
      return [
        session.importer.add([file], (asset) => {
          const before = mediaClip(documentOf(session), clipId)?.duration ?? 0;
          if (!replaceMedia(session, clipId, asset)) return;
          const after = mediaClip(documentOf(session), clipId)?.duration ?? 0;
          if (after < before) short.push(asset.name);
        }),
      ];
    }),
  );
  return { short };
}

/** El único clip de vídeo, imagen o sonido seleccionado, si se puede cambiar. */
export function replaceableClip(session: EditorSession) {
  const [id, ...others] = selectedClipIds(session);
  const found = id && others.length === 0 ? findClip(documentOf(session), id) : undefined;
  return found && found.clip.kind === 'media' && !found.track.locked ? found : undefined;
}

export async function chooseReplacement(session: EditorSession): Promise<void> {
  const found = replaceableClip(session);
  if (!found) return;
  const files = await pickFiles({ accept: acceptedFiles(found.track.kind) });
  await replaceWithFiles(session, [found.clip.id], files);
}
