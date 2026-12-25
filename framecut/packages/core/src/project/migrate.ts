import { mediaClipDefaults } from './clip';

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Transforma los elementos que tienen la forma esperada. El resto lo rechazará la validación. */
const mapList = (value: unknown, change: (item: Fields) => Fields): unknown =>
  Array.isArray(value)
    ? value.map((item: unknown) => (isObject(item) ? change(item) : item))
    : value;

/** La versión 1 solo tenía clips de medios con posición, tramo de origen y velocidad. */
function fromVersion1(document: Fields): Fields {
  return {
    ...document,
    schemaVersion: 2,
    tracks: mapList(document.tracks, (track) => ({
      transitions: [],
      ...track,
      clips: mapList(track.clips, (clip) => ({ ...mediaClipDefaults(), ...clip })),
    })),
  };
}

/** Lleva un documento antiguo a la versión actual sin modificar el original. */
export function migrate(input: unknown, version: number | undefined): unknown {
  return version === 1 && isObject(input) ? fromVersion1(input) : input;
}
