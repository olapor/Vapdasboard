import type { Box } from './frame-edges';

/** Una cara vista en un instante. Todo en fracciones de la imagen; `x` e `y` son su centro. */
export interface SeenFace {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Cuánto se le mueve la boca. Solo sirve para comparar con otras caras del mismo plano. */
  talk: number;
}

export interface FaceSample {
  /** Segundos del original. */
  at: number;
  /** Empieza otro plano. */
  cut: boolean;
  /** Cuándo empieza de verdad ese plano: un poco antes de esta mirada. */
  since?: number;
  faces: SeenFace[];
}

/** Lo que se ha visto en una parte del vídeo. */
export interface Seen {
  samples: FaceSample[];
  /** La cámara de quien juega, si se ha buscado y está. Sin `box`, no se le ve un borde claro. */
  facecam?: { spot: Spot; box?: Box | undefined } | undefined;
}

export interface Spot {
  x: number;
  y: number;
  width: number;
}

interface Track {
  /** Una por instante del plano; vacía cuando no se le ve. */
  spots: (SeenFace | undefined)[];
}

export interface Shot {
  from: number;
  to: number;
  /** Dónde tiene que mirar la cámara. Entre puntos se mueve con suavidad, salvo que salte. */
  path: { at: number; x: number; y: number; jump: boolean }[];
  /** Tamaño habitual de la cara a la que se mira. Cero si no hay ninguna. */
  face: number;
  /** Las dos personas principales, de izquierda a derecha, si salen a la vez casi todo el plano. */
  pair: [Spot, Spot] | undefined;
}

const median = (values: readonly number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const spotOf = (faces: readonly SeenFace[]): Spot => ({
  x: median(faces.map(({ x }) => x)),
  y: median(faces.map(({ y }) => y)),
  width: median(faces.map(({ width }) => width)),
});

/** Une las caras de un plano en personas. */
function follow(samples: readonly FaceSample[]): Track[] {
  const tracks: (Track & { last: SeenFace })[] = [];
  samples.forEach(({ faces }, index) => {
    const free = new Set(tracks);
    for (const face of [...faces].sort((a, b) => b.width - a.width)) {
      const near = [...free]
        .map((track) => ({
          track,
          distance: Math.hypot(track.last.x - face.x, track.last.y - face.y),
        }))
        .filter(({ distance }) => distance < Math.max(0.06, face.width * 1.2))
        .sort((a, b) => a.distance - b.distance)[0]?.track;
      const track = near ?? { spots: [], last: face };
      if (!near) tracks.push(track);
      free.delete(track);
      track.spots[index] = face;
      track.last = face;
    }
  });
  const enough = Math.max(1, samples.length * 0.15);
  // Lo que solo aparece un momento suele ser un error o alguien que pasa.
  return tracks.filter(({ spots }) => spots.filter(Boolean).length >= enough);
}

const SMOOTH = 4;
/** Lo que tiene que durar la voz de otro para pasar a él, y lo mínimo que se queda la cámara. */
const TAKES_OVER = 4;
const STAYS = 8;

/** Quién habla en cada instante, sin cambiar por un gesto suelto. */
function speakers(tracks: readonly Track[], length: number): number[] {
  const strength = tracks.map(({ spots }) =>
    Array.from({ length }, (_, index) => {
      let sum = 0;
      let seen = 0;
      for (let at = Math.max(0, index - SMOOTH); at <= Math.min(length - 1, index + SMOOTH); at++) {
        const spot = spots[at];
        if (!spot) continue;
        sum += spot.talk;
        seen++;
      }
      // Sin verle la cara no se puede saber: cuenta poco.
      return seen > 0 ? (sum / seen + 1) * (seen / (2 * SMOOTH + 1)) : 0;
    }),
  );
  const sizes = tracks.map(({ spots }) => spotOf(spots.filter((spot) => spot !== undefined)).width);
  const biggest = Math.max(...sizes);
  const value = (track: number, at: number) =>
    // Quien está al fondo tiene que destacar más.
    (strength[track]?.[at] ?? 0) * Math.sqrt((sizes[track] ?? 0) / biggest);
  const bestAt = (at: number) =>
    tracks.reduce((best, _, track) => (value(track, at) > value(best, at) ? track : best), 0);

  let current = bestAt(Math.min(SMOOTH, length - 1));
  let since = 0;
  let pressing = 0;
  return Array.from({ length }, (_, at) => {
    const best = bestAt(at);
    pressing = best !== current && value(best, at) > value(current, at) * 1.3 ? pressing + 1 : 0;
    if (pressing >= TAKES_OVER && at - since >= STAYS) {
      current = best;
      since = at;
      pressing = 0;
    }
    return current;
  });
}

const startOf = (sample: FaceSample | undefined) => sample?.since ?? sample?.at ?? 0;

function planShot(samples: readonly FaceSample[], to: number, view: number): Shot {
  const from = startOf(samples[0]);
  const tracks = follow(samples);
  const still = { x: 0.5, y: 0.5 };
  if (tracks.length === 0) {
    return { from, to, path: [{ at: from, ...still, jump: true }], face: 0, pair: undefined };
  }
  const who = speakers(tracks, samples.length);
  const spots = tracks.map(({ spots: list }) => spotOf(list.filter((spot) => spot !== undefined)));

  const [first, second] = tracks
    .map(({ spots: list }, index) => ({
      spot: spots[index] ?? { ...still, width: 0 },
      seen: list.filter(Boolean).length / samples.length,
    }))
    .filter(({ seen }) => seen > 0.5)
    .sort((a, b) => b.spot.width - a.spot.width)
    .map(({ spot }) => spot);
  const apart = first && second && Math.abs(first.x - second.x) > (first.width + second.width) / 2;
  const pair =
    apart && second.width > first.width * 0.45
      ? ((first.x < second.x ? [first, second] : [second, first]) as [Spot, Spot])
      : undefined;
  // Si los dos caben en el encuadre, no hace falta elegir.
  const together =
    pair && pair[1].x - pair[0].x + (pair[0].width + pair[1].width) / 2 < view * 0.85;

  const path: Shot['path'] = [];
  let looking: number | undefined;
  samples.forEach(({ at }, index) => {
    const track = who[index] ?? 0;
    const seen = together
      ? { x: (pair[0].x + pair[1].x) / 2, y: (pair[0].y + pair[1].y) / 2 }
      : tracks[track]?.spots[index];
    const target = seen ?? (looking === track ? undefined : spots[track]);
    if (!target) return;
    const last = path.at(-1);
    const jump = !last || (!together && looking !== track);
    looking = track;
    // Como un cámara: no corrige cada pequeño movimiento.
    if (last && !jump && Math.abs(target.x - last.x) < view * 0.14) return;
    path.push({ at, x: target.x, y: target.y, jump });
  });
  // Un solo sitio, el habitual, en vez de donde estuviera al empezar.
  if (path.length === 1 && path[0] && !together) Object.assign(path[0], pick(spots[who[0] ?? 0]));
  const face = median(who.map((track) => spots[track]?.width ?? 0));
  return { from, to, path, face: together ? Math.min(pair[0].width, pair[1].width) : face, pair };
}

const pick = (spot: Spot | undefined) => (spot ? { x: spot.x, y: spot.y } : {});

/** Separa los planos y decide, en cada uno, a quién mirar. `view` es qué parte del ancho se ve. */
export function planShots(samples: readonly FaceSample[], view: number): Shot[] {
  const groups: FaceSample[][] = [];
  for (const sample of samples) {
    const group = groups.at(-1);
    if (group && !sample.cut) group.push(sample);
    else groups.push([sample]);
  }
  return groups.map((group, index) =>
    planShot(group, index + 1 < groups.length ? startOf(groups[index + 1]?.[0]) : Infinity, view),
  );
}

/** La cámara de quien juega: una cara pequeña que no se mueve de su sitio, pegada a un borde. */
export function findFacecam(samples: readonly FaceSample[]): Spot | undefined {
  const cells = new Map<string, SeenFace[]>();
  for (const { faces } of samples) {
    for (const face of faces) {
      if (face.width > 0.2) continue;
      const key = `${Math.round(face.x * 6)}-${Math.round(face.y * 6)}`;
      cells.set(key, [...(cells.get(key) ?? []), face]);
    }
  }
  const [steady] = [...cells.values()].sort((a, b) => b.length - a.length);
  if (!steady || steady.length < samples.length * 0.35) return undefined;
  const spot = spotOf(steady);
  const edge = Math.min(spot.x, 1 - spot.x, spot.y, 1 - spot.y);
  return edge < 0.3 ? spot : undefined;
}
