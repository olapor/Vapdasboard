import { neutralCurves, NEUTRAL_COLOR } from '../frame/graph';
import type { ColorAdjustments, LayerEffect, ToneCurves } from '../frame/graph';
import type { Clip } from './clip';
import { deepCopy } from './deep-copy';

export const FILTER_NAMES = [
  'vivid',
  'warm',
  'golden',
  'cool',
  'cinema',
  'matte',
  'vintage',
  'dream',
  'night',
  'bleach',
  'mono',
  'noir',
] as const;
export type FilterName = (typeof FILTER_NAMES)[number];

interface Filter {
  color?: Partial<ColorAdjustments>;
  curves?: Partial<ToneCurves>;
  effects?: LayerEffect[];
}

/** De pares [entrada, salida]. */
const curve = (...points: [number, number][]) => points.map(([x, y]) => ({ x, y }));

const FILTERS: Record<FilterName, Filter> = {
  vivid: { color: { saturation: 0.35, contrast: 0.12, shadows: 0.1 } },
  warm: { color: { temperature: 0.35, saturation: 0.08, exposure: 0.03 } },
  golden: {
    color: { temperature: 0.5, tint: 0.08, saturation: 0.15, highlights: -0.2 },
    curves: { master: curve([0, 0.03], [0.5, 0.54], [1, 0.98]) },
  },
  cool: { color: { temperature: -0.35, saturation: -0.05, contrast: 0.05 } },
  cinema: {
    color: { contrast: 0.12, saturation: -0.08 },
    curves: {
      red: curve([0, 0], [0.25, 0.2], [0.75, 0.81], [1, 1]),
      blue: curve([0, 0.07], [0.25, 0.29], [0.75, 0.7], [1, 0.92]),
    },
  },
  matte: {
    color: { saturation: -0.15 },
    curves: { master: curve([0, 0.11], [0.3, 0.33], [1, 0.94]) },
  },
  vintage: {
    color: { saturation: -0.25, temperature: 0.22 },
    curves: {
      master: curve([0, 0.08], [0.5, 0.52], [1, 0.93]),
      blue: curve([0, 0.12], [1, 0.84]),
    },
    effects: [
      { type: 'grain', amount: 0.35 },
      { type: 'vignette', amount: 0.35 },
    ],
  },
  dream: { color: { exposure: 0.12, contrast: -0.18, shadows: 0.35, tint: 0.12 } },
  night: {
    color: { exposure: -0.35, temperature: -0.55, saturation: -0.3, contrast: 0.1 },
    effects: [{ type: 'vignette', amount: 0.45 }],
  },
  bleach: { color: { saturation: -0.55, contrast: 0.35, highlights: 0.15 } },
  mono: { effects: [{ type: 'monochrome', amount: 1 }] },
  noir: {
    color: { contrast: 0.4, exposure: -0.08 },
    effects: [
      { type: 'monochrome', amount: 1 },
      { type: 'grain', amount: 0.3 },
      { type: 'vignette', amount: 0.55 },
    ],
  },
};

/** Efectos que forman parte del aspecto: un filtro los sustituye. El resto son del usuario. */
const LOOK_EFFECTS: readonly LayerEffect['type'][] = ['monochrome', 'grain', 'vignette'];

type Look = Pick<Clip, 'color' | 'curves' | 'effects'>;

/** Aspecto de un clip con un filtro, o sin ninguno con `null`. Son ajustes normales: se pueden retocar. */
export function filterLook(filter: FilterName | null, effects: readonly LayerEffect[]): Look {
  const chosen: Filter = filter ? FILTERS[filter] : {};
  return deepCopy({
    color: { ...NEUTRAL_COLOR, ...chosen.color },
    curves: { ...neutralCurves(), ...chosen.curves },
    effects: [
      ...effects.filter(({ type }) => !LOOK_EFFECTS.includes(type)),
      ...(chosen.effects ?? []),
    ],
  });
}

/** Filtro con el que coincide un clip. `null` es el original y `undefined`, un aspecto propio. */
export function currentFilter(clip: Look): FilterName | null | undefined {
  const key = ({ color, curves, effects }: Look) =>
    JSON.stringify([
      Object.entries(color).sort(([a], [b]) => a.localeCompare(b)),
      [curves.master, curves.red, curves.green, curves.blue],
      effects
        .filter(({ type }) => LOOK_EFFECTS.includes(type))
        .map(({ type, amount }) => [type, amount])
        .sort(([a], [b]) => String(a).localeCompare(String(b))),
    ]);
  const wanted = key(clip);
  return [null, ...FILTER_NAMES].find((filter) => key(filterLook(filter, [])) === wanted);
}
