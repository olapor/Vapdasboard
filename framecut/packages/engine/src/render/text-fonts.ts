import type { ProjectDocument } from '@framecut/core';
import { shownText } from './text-box';
import { cssFont } from './text-layout';

/** Lo que hace falta de un `FontFaceSet`. Existe en la página y dentro de un Worker. */
interface FontLoader {
  load: (font: string, text: string) => Promise<unknown>;
}

/**
 * Carga los tipos de letra que usan los textos de un documento, y de cada uno solo los juegos de
 * caracteres que necesitan. Hay que esperarla antes de dibujar: un lienzo no repinta cuando llega la
 * letra. Falla si falta alguna.
 */
export async function loadTextFonts(document: ProjectDocument, fonts: FontLoader): Promise<void> {
  const needed = new Map<string, Set<string>>();
  for (const clip of document.tracks.flatMap((track) => (track.hidden ? [] : track.clips))) {
    if (clip.kind !== 'text') continue;
    const font = cssFont(clip.text, 16);
    const characters = needed.get(font) ?? new Set();
    for (const character of shownText(clip.text)) characters.add(character);
    needed.set(font, characters);
  }
  // Todas terminan antes de fallar: con las que sí hay se puede dibujar el resto.
  const results = await Promise.allSettled(
    [...needed].map(([font, characters]) => fonts.load(font, [...characters].join(''))),
  );
  if (results.some(({ status }) => status === 'rejected')) {
    throw new Error('No se ha podido cargar el tipo de letra');
  }
}
