import { deepCopy } from '../project/deep-copy';
import type { ProjectDocument } from '../project/schema';
import { snapToFrame } from './timing';
import { clearRange, settleTransitions } from './track';

/**
 * Copia de un proyecto con lo que hay entre dos instantes, que pasa a empezar en cero. El original no
 * cambia. Los clips que cruzan un borde se recortan, y los archivos que ya no se usan no se llevan.
 */
export function excerpt(source: ProjectDocument, from: number, to: number): ProjectDocument {
  const document = deepCopy(source);
  const { frameRate } = document.settings;
  const start = snapToFrame(from, frameRate);
  const end = snapToFrame(to, frameRate);
  const used = new Set<string>();
  for (const track of document.tracks) {
    // Ningún clip queda partido por el medio: cada corte toca un borde, y se conserva su identidad.
    clearRange(track, end, Infinity, (id) => id);
    clearRange(track, 0, start, (id) => id);
    for (const clip of track.clips) {
      clip.start -= start;
      if (clip.kind === 'media') used.add(clip.assetId);
    }
    settleTransitions(track, frameRate);
  }
  return {
    ...document,
    assets: Object.fromEntries(Object.entries(document.assets).filter(([id]) => used.has(id))),
    markers: document.markers.filter((time) => time >= start && time < end).map((t) => t - start),
  };
}
