import { NEUTRAL_COLOR, neutralCurves, neutralFraming } from '../frame/graph';

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Transforma los elementos que tienen la forma esperada. El resto lo rechazará la validación. */
const mapList = (value: unknown, change: (item: Fields) => Fields): unknown =>
  Array.isArray(value)
    ? value.map((item: unknown) => (isObject(item) ? change(item) : item))
    : value;

const mapClips = (document: Fields, change: (clip: Fields) => Fields): unknown =>
  mapList(document.tracks, (track) => ({ ...track, clips: mapList(track.clips, change) }));

/** Completa un objeto con lo que le falta. Si no lo es, se deja para que la validación lo rechace. */
const complete = (value: unknown, missing: Fields): unknown =>
  isObject(value) ? { ...missing, ...value } : value;

/**
 * La versión 1 solo tenía clips de medios con posición, tramo de origen y velocidad. Los valores están
 * escritos aquí, y no tomados de los actuales, porque describen la versión 2 y no deben cambiar.
 */
function fromVersion1(document: Fields): Fields {
  return {
    ...document,
    schemaVersion: 2,
    tracks: mapList(document.tracks, (track) => ({
      transitions: [],
      ...track,
      clips: mapList(track.clips, (clip) => ({
        kind: 'media',
        transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
        color: { exposure: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0 },
        effects: [],
        keyframes: {},
        audio: { volume: 1, fadeIn: 0, fadeOut: 0 },
        ...clip,
      })),
    })),
  };
}

/** La versión 3 añadió encuadre, croma, curvas, fusión, estilos de texto y animaciones. */
function fromVersion2(document: Fields): Fields {
  return {
    ...document,
    schemaVersion: 3,
    tracks: mapClips(document, (clip) => ({
      curves: neutralCurves(),
      blend: 'normal',
      ...(clip.kind === 'text'
        ? { animation: { in: null, out: null } }
        : { framing: neutralFraming(), chroma: null }),
      ...clip,
      color: complete(clip.color, {
        highlights: NEUTRAL_COLOR.highlights,
        shadows: NEUTRAL_COLOR.shadows,
      }),
      ...(clip.kind === 'text' && { text: complete(clip.text, TEXT_ADDED_IN_3) }),
    })),
  };
}

/** La versión 4 llevó las animaciones de entrada y salida a los vídeos y las imágenes, y añadió marcadores. */
function fromVersion3(document: Fields): Fields {
  return {
    markers: [],
    ...document,
    schemaVersion: 4,
    tracks: mapClips(document, (clip) => ({ animation: { in: null, out: null }, ...clip })),
  };
}

/** La versión 5 añadió las curvas de velocidad, que son opcionales: no hay nada que completar. */
const fromVersion4 = (document: Fields): Fields => ({ ...document, schemaVersion: 5 });

const MIGRATIONS = [fromVersion1, fromVersion2, fromVersion3, fromVersion4];

const TEXT_ADDED_IN_3 = {
  italic: false,
  boxOpacity: 1,
  boxRadius: 0,
  letterSpacing: 0,
  lineHeight: 1.2,
  outline: null,
  shadow: null,
};

/** Lleva un documento antiguo a la versión actual sin modificar el original. */
export function migrate(input: unknown, version: number | undefined): unknown {
  if (!isObject(input) || !version || version < 1) return input;
  return MIGRATIONS.slice(version - 1).reduce<Fields>((document, next) => next(document), input);
}
