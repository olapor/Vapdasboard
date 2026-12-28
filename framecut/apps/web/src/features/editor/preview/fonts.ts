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
          descriptors: readDescriptors(read),
        },
      ];
    }),
  );
}

/** Solo los que declara: uno vacío no es válido y dejaría la letra inservible dentro del Worker. */
function readDescriptors(read: (property: string) => string): FontFaceDescriptors {
  const declared = {
    weight: read('font-weight'),
    stretch: read('font-stretch'),
    style: read('font-style'),
    unicodeRange: read('unicode-range'),
  };
  return Object.fromEntries(Object.entries(declared).filter(([, value]) => value !== ''));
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
