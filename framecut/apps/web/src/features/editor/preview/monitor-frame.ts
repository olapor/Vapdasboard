import { frameDuration, projectDuration } from '@framecut/core';
import type { ProjectDocument, ProjectSettings } from '@framecut/core';
import type { SourceProblem } from '@framecut/engine';

interface Size {
  width: number;
  height: number;
}

/** Al final del montaje se sigue viendo el último fotograma, no el vacío que viene después. */
export function shownTime(document: ProjectDocument, playhead: number): number {
  const duration = projectDuration(document);
  return playhead === duration && duration > 0
    ? duration - frameDuration(document.settings.frameRate)
    : playhead;
}

/**
 * Píxeles que hacen falta para llenar el hueco sin deformar la imagen. Nunca más que los del
 * proyecto: componerlos no se notaría. `undefined` si no hay hueco.
 */
export function outputSize(
  { width, height }: Pick<ProjectSettings, 'width' | 'height'>,
  viewport: Size,
  pixelRatio: number,
): Size | undefined {
  const fit = Math.min(viewport.width / width, viewport.height / height) * pixelRatio;
  if (!(fit > 0)) return undefined;
  const scale = Math.min(1, fit);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Sin los caracteres que algún sistema no admite en un nombre de archivo. */
export const frameFileName = (project: string, timecode: string) =>
  `${project.replaceAll(/[\\/:*?"<>|]/g, '-')} ${timecode.replaceAll(/[:;]/g, '-')}.png`;

export function uniqueProblems(problems: readonly SourceProblem[]): SourceProblem[] {
  return [...new Map(problems.map((problem) => [problem.assetId, problem])).values()];
}
