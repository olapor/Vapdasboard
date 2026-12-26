import { FLICKS_PER_SECOND } from '../time';

/** Un subtítulo suelto, todavía sin ajustar a los fotogramas de ningún proyecto. En flicks. */
export interface Cue {
  start: number;
  end: number;
  text: string;
  /** Cuándo empieza cada palabra, si se sabe. */
  words?: number[];
}

const TIME = String.raw`(?:(\d{1,3})\s*:\s*)?(\d{1,3})\s*:\s*(\d{1,2})(?:\s*[.,:]\s*(\d{1,3}))?`;
/** Tolera flechas escritas a medias, espacios de más y lo que venga detrás (posición, ajustes). */
const TIMING = new RegExp(String.raw`^\s*${TIME}\s*(?:-{1,3}|–|—|=)\s*>\s*${TIME}(?=\s|$)`);

function toFlicks(parts: readonly (string | undefined)[]): number {
  const [hours, minutes, seconds, fraction] = parts;
  const whole = Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(seconds);
  // «,5» es medio segundo, no cinco milésimas.
  const thousandths = Number((fraction ?? '0').padEnd(3, '0'));
  return (whole * 1000 + thousandths) * (FLICKS_PER_SECOND / 1000);
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  nbsp: '\u00A0',
  quot: '"',
  lrm: '\u200E',
  rlm: '\u200F',
};

/** Solo el texto: ni formato HTML, ni marcas de karaoke, ni órdenes de colocación de otros programas. */
function plainText(lines: readonly string[]): string {
  return lines
    .join('\n')
    .replaceAll(/\{\\[^}]*\}/g, '')
    .replaceAll(/\{\/?[ibu]\}/gi, '')
    .replaceAll(/<\/?(?:[a-z][^<>]*|\d[\d:.]*)>/gi, '')
    .replaceAll(/&(#\d+|#x[\da-f]+|[a-z]+);/gi, (entity, name: string) => {
      if (!name.startsWith('#')) return ENTITIES[name.toLowerCase()] ?? entity;
      const code = /^#x/i.test(name) ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join('\n');
}

/**
 * Lee SRT y WebVTT. Se guía solo por las líneas de tiempo, así que admite archivos sin numerar, mal
 * numerados o sin líneas en blanco entre subtítulos. Devuelve los subtítulos por orden de inicio;
 * los que no tienen texto o acaban antes de empezar se descartan y se cuentan.
 */
export function parseSubtitles(source: string): { cues: Cue[]; discarded: number } {
  const lines = source
    .replaceAll('\0', '')
    .replace(/^\uFEFF/, '')
    .split(/\r\n|\n|\r/);
  const vtt = /^WEBVTT(?:\s|$)/.test(lines[0] ?? '');
  const timings = lines.flatMap((line, index) => {
    const match = TIMING.exec(line);
    if (!match) return [];
    return [{ index, start: toFlicks(match.slice(1, 5)), end: toFlicks(match.slice(5, 9)) }];
  });

  const cues: Cue[] = [];
  let discarded = 0;
  timings.forEach(({ index, start, end }, position) => {
    const next = timings[position + 1];
    let body = lines.slice(index + 1, next?.index);
    if (next) body = withoutIdentifier(body, vtt, position + 2);
    if (vtt) body = firstBlock(body);
    const text = plainText(body);
    if (text === '' || end <= start) discarded++;
    else cues.push({ start, end, text });
  });
  // `sort` es estable: a igual inicio se conserva el orden del archivo.
  return { cues: cues.sort((a, b) => a.start - b.start), discarded };
}

/** Quita del final el número o el nombre del subtítulo siguiente. */
function withoutIdentifier(body: string[], vtt: boolean, expected: number): string[] {
  const last = body.at(-1)?.trim();
  if (last === undefined || last === '') return body;
  const separated = body.length === 1 || body.at(-2)?.trim() === '';
  const numbered = /^\d+$/.test(last) && (separated ? body.length > 1 : Number(last) === expected);
  return numbered || (vtt && separated && body.length > 1) ? body.slice(0, -1) : body;
}

/** En VTT una línea en blanco cierra el subtítulo. Lo que sigue es una nota o un estilo. */
function firstBlock(body: string[]): string[] {
  const blank = body.findIndex((line) => line.trim() === '');
  return blank === -1 ? body : body.slice(0, blank);
}
