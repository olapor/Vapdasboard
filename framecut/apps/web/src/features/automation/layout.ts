import { FLICKS_PER_SECOND, frameDuration, snapToFrame } from '@framecut/core';
import type { FrameRate, Framing, MediaClip } from '@framecut/core';
import { planShots } from './faces/camera';
import type { Seen, Shot, Spot } from './faces/camera';
import type { Box } from './faces/frame-edges';
import { needsFaces } from './recipe';
import type { Recipe } from './recipe';

interface Size {
  width: number;
  height: number;
}

/** Trozo del original en el montaje, en flicks. */
export interface Piece {
  index: number;
  start: number;
  duration: number;
  sourceIn: number;
}

/** Cómo se coloca un trozo en una capa. */
export interface Placement {
  framing: Pick<Framing, 'fit' | 'crop'>;
  transform: Partial<MediaClip['transform']>;
  keyframes: MediaClip['keyframes'];
}

export interface Placed extends Piece {
  main: Placement;
  /** Lo que va encima, si el cuadro se reparte. */
  second?: Placement | undefined;
}

export interface Layout {
  pieces: Placed[];
  /** Altura de la unión entre las dos partes del cuadro, si siempre está en el mismo sitio. */
  seam: number | undefined;
}

const WHOLE: Box = { left: 0, top: 0, right: 1, bottom: 1 };
const NO_CROP = { left: 0, top: 0, right: 0, bottom: 0 };
const FACECAM_SHARE = 0.36;
/** Lo que tarda la cámara en ir de un sitio a otro. */
const MOVE = 0.7 * FLICKS_PER_SECOND;
/** Parte del ancho que debe ocupar una cara, y cuánto se acerca la imagen como mucho para lograrlo. */
const FACE_SHARE = 0.24;
const MAX_ZOOM = 1.5;
/** La cara queda algo por encima del centro. */
const EYE_LINE = 0.4;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Recorta un rectángulo del original y lo lleva a una franja del cuadro a todo lo ancho. */
function intoBand(
  { source, frame }: { source: Size; frame: Size },
  look: { x: number; y: number; width: number },
  band: { top: number; share: number },
  /** De dónde no puede salirse. */
  limits: Box = WHOLE,
): Placement {
  const ratio = source.width / source.height / (frame.width / (frame.height * band.share));
  const [most, tallest] = [limits.right - limits.left, limits.bottom - limits.top];
  const width = Math.min(Math.max(look.width, 0.06), most, tallest / ratio);
  const height = width * ratio;
  const left = clamp(look.x - width / 2, limits.left, limits.right - width);
  const top = clamp(look.y - height * EYE_LINE, limits.top, limits.bottom - height);
  return {
    framing: {
      fit: 'contain',
      crop: { left, top, right: 1 - width - left, bottom: 1 - height - top },
    },
    transform: { y: band.top + band.share / 2 - 0.5 },
    keyframes: {},
  };
}

/** Aparta un poco el juego, si hace falta, para que no se cuele la cámara por un lado. */
function gameCenter({ source, frame }: { source: Size; frame: Size }, share: number, box?: Box) {
  const width = Math.min(1, frame.width / (frame.height * share) / (source.width / source.height));
  const [left, right] = [0.5 - width / 2, 0.5 + width / 2];
  if (!box) return 0.5;
  const atLeft = box.left + box.right < 1;
  const over = atLeft ? box.right - left : right - box.left;
  // Más allá se perdería el centro, que es donde pasa todo.
  const shift = over > 0 && over < 0.14 ? over + 0.006 : 0;
  return clamp(0.5 + (atLeft ? shift : -shift), width / 2, 1 - width / 2);
}

const CENTERED: Placement = {
  framing: { fit: 'cover', crop: NO_CROP },
  transform: {},
  keyframes: {},
};

/** Llena el cuadro y mueve la imagen para que se vea a quien toca. */
function followShot(
  { source, frame }: { source: Size; frame: Size },
  shot: Shot,
  piece: Piece,
  step: number,
): Placement {
  if (shot.face === 0) return CENTERED;
  const aspect = source.width / source.height / (frame.width / frame.height);
  const [wide, tall] = [Math.max(1, aspect), Math.max(1, 1 / aspect)];
  const scale = clamp(FACE_SHARE / (shot.face * wide), 1, MAX_ZOOM);
  const offset = (value: number, size: number, line: number) =>
    clamp(
      line - 0.5 + (0.5 - value) * size * scale,
      -(size * scale - 1) / 2,
      (size * scale - 1) / 2,
    );
  const place = ({ x, y }: { x: number; y: number }) => ({
    x: offset(x, wide, 0.5),
    y: offset(y, tall, EYE_LINE),
  });
  const [origin] = shot.path;
  if (!origin) return CENTERED;

  const x: NonNullable<MediaClip['keyframes']['x']> = [];
  const y: typeof x = [];
  const add = (time: number, spot: { x: number; y: number }) => {
    const at = Math.round(time);
    // Un movimiento que empieza antes de acabar el anterior lo sustituye.
    while ((x.at(-1)?.time ?? -Infinity) >= at) {
      x.pop();
      y.pop();
    }
    x.push({ time: at, value: spot.x, curve: 'smooth' });
    y.push({ time: at, value: spot.y, curve: 'smooth' });
  };
  let last = place(origin);
  for (const point of shot.path.slice(1)) {
    // Los tiempos de los keyframes son del clip, y pueden quedar fuera de él.
    const at = point.at * FLICKS_PER_SECOND - piece.sourceIn;
    const next = place(point);
    if (point.jump) {
      const frameAt = Math.round(at / step) * step;
      add(frameAt - step, last);
      add(frameAt, next);
    } else {
      // Se adelanta un poco: así llega a la vez que la persona.
      add(at - MOVE * 0.6, last);
      add(at + MOVE * 0.4, next);
    }
    last = next;
  }
  const still = x.length === 0 || x.every(({ value }) => value === x[0]?.value);
  const stillY = y.every(({ value }) => value === y[0]?.value);
  return {
    framing: { fit: 'cover', crop: NO_CROP },
    transform: { scale, ...place(origin), ...(still && x[0] && { x: x[0].value }) },
    keyframes: { ...(!still && { x }), ...(!stillY && { y }) },
  };
}

/** Parte los trozos donde cambia el plano: cada uno se encuadra a su manera. */
function byShot(pieces: readonly Piece[], shots: readonly Shot[], rate: FrameRate) {
  const least = frameDuration(rate) * 2;
  return pieces.flatMap((piece) => {
    const end = piece.sourceIn + piece.duration;
    const inside = shots.filter(
      ({ from, to }) => to * FLICKS_PER_SECOND > piece.sourceIn && from * FLICKS_PER_SECOND < end,
    );
    const parts: { piece: Piece; shot: Shot | undefined }[] = [];
    let start = piece.start;
    inside.forEach((shot, index) => {
      const next = inside[index + 1];
      const until = next
        ? snapToFrame(
            piece.start + Math.max(0, next.from * FLICKS_PER_SECOND - piece.sourceIn),
            rate,
          )
        : piece.start + piece.duration;
      if (until - start < least && next) return;
      const sourceIn = piece.sourceIn + start - piece.start;
      parts.push({ piece: { ...piece, start, duration: until - start, sourceIn }, shot });
      start = until;
    });
    return parts.length > 0 ? parts : [{ piece, shot: undefined }];
  });
}

/** Decide qué parte del original se ve en cada momento. */
export function planLayout(
  pieces: readonly Piece[],
  options: {
    fit: Recipe['fit'];
    source: Size;
    frame: Size;
    rate: FrameRate;
    seen: Seen | undefined;
  },
): Layout {
  const { fit, source, frame, rate, seen } = options;
  const sizes = { source, frame };
  if (!needsFaces(fit) || !seen || seen.samples.every(({ faces }) => faces.length === 0)) {
    return { pieces: pieces.map((piece) => ({ ...piece, main: CENTERED })), seam: undefined };
  }

  if (fit === 'facecam' && seen.facecam) {
    const { spot, box } = seen.facecam;
    const second = intoBand(
      sizes,
      { ...spot, width: box ? 1 : spot.width * 3 },
      { top: 0, share: FACECAM_SHARE },
      box,
    );
    const game = { top: FACECAM_SHARE, share: 1 - FACECAM_SHARE };
    const main = intoBand(sizes, { x: gameCenter(sizes, game.share, box), y: 0.5, width: 1 }, game);
    return {
      pieces: pieces.map((piece) => ({ ...piece, main, second })),
      seam: FACECAM_SHARE,
    };
  }

  const step = frameDuration(rate);
  const view = Math.min(1, frame.width / frame.height / (source.width / source.height));
  const shots = planShots(seen.samples, view);
  const placed = byShot(pieces, shots, rate).map(({ piece, shot }): Placed => {
    if (!shot) return { ...piece, main: CENTERED };
    if (fit === 'duo' && shot.pair) {
      const [left, right] = shot.pair;
      // A los dos se les ve igual de grandes, sin que el recorte de uno llegue al otro.
      const between = (right.x - left.x) * 0.98;
      const wide = (spot: Spot) => Math.min(spot.width * 3.4, between, 1);
      return {
        ...piece,
        second: intoBand(sizes, { ...left, width: wide(left) }, { top: 0, share: 0.5 }),
        main: intoBand(sizes, { ...right, width: wide(right) }, { top: 0.5, share: 0.5 }),
      };
    }
    return { ...piece, main: followShot(sizes, shot, piece, step) };
  });
  const split = placed.length > 0 && placed.every(({ second }) => second);
  return { pieces: placed, seam: split ? 0.5 : undefined };
}
