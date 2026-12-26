import type { ProjectDocument } from '@framecut/core';
import { SourceError } from '../frames/media-library';
import type { LoadMedia, SourceProblem } from '../frames/media-library';

/** Recursos de los clips que se ven. */
export const visibleAssets = (document: ProjectDocument): string[] =>
  document.tracks
    .filter((track) => !track.hidden && track.kind === 'video')
    .flatMap((track) => track.clips)
    .flatMap((clip) => (clip.kind === 'media' ? [clip.assetId] : []));

/** Comprueba antes de empezar que están todos. */
export async function checkSources(assetIds: readonly string[], load: LoadMedia): Promise<void> {
  for (const assetId of new Set(assetIds)) {
    if (!(await load(assetId))) throw new SourceError({ assetId, reason: 'missing' });
  }
}

/** Una capa que no se puede leer detiene la exportación: nunca se deja fuera sin avisar. */
export function failOn([problem]: readonly SourceProblem[]): void {
  if (problem) throw new SourceError(problem);
}
