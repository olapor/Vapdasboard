import type { ProjectDocument } from '@framecut/core';
import { loadTextFonts } from '@framecut/engine';

export interface FontFile {
  family: string;
  source: string;
  descriptors: FontFaceDescriptors;
}

/**
 * Las fuentes declaradas en la página no existen dentro de un Worker. Se leen de la hoja de estilos
 * para no repetir sus direcciones ni sus rangos de caracteres.
 */
export function pageFonts(): FontFile[] {
  return [...document.styleSheets].flatMap((sheet) =>
    fontFaces(sheet).flatMap(({ style }) => {
      const read = (property: string) => style.getPropertyValue(property);
      const url = /url\(["']?(.+?)["']?\)/.exec(read('src'))?.[1];
      if (!url) return [];
      const absolute = new URL(url, sheet.href ?? document.baseURI).href;
      return [
        {
          family: read('font-family').replaceAll(/["']/g, ''),
          source: `url("${absolute}")`,
          descriptors: {
            weight: read('font-weight'),
            stretch: read('font-stretch'),
            style: read('font-style'),
            unicodeRange: read('unicode-range'),
          },
        },
      ];
    }),
  );
}

function fontFaces(sheet: CSSStyleSheet): CSSFontFaceRule[] {
  try {
    return [...sheet.cssRules].filter((rule) => rule instanceof CSSFontFaceRule);
  } catch {
    return []; // Una hoja de otro origen, p. ej. de una extensión del navegador.
  }
}

const workerFonts = () => (self as unknown as { fonts: FontFaceSet }).fonts;

/** Las declara dentro de un Worker, sin descargar ninguna todavía. */
export function registerFonts(fonts: readonly FontFile[]): void {
  for (const { family, source, descriptors } of fonts) {
    workerFonts().add(new FontFace(family, source, descriptors));
  }
}

/** Descarga las que usan los textos del documento. Falla si falta alguna. */
export const loadDocumentFonts = (document: ProjectDocument) =>
  loadTextFonts(document, workerFonts());
