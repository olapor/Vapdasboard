import type { Clip, TextAnimation, TextAnimationType } from '../project/clip';

/** Lo que la animación suma a la transformación del clip. */
interface Motion {
  x: number;
  y: number;
  scale: number;
  opacity: number;
  /** Parte ya escrita, de 0 a 1. */
  reveal: number;
}

export const STILL: Motion = { x: 0, y: 0, scale: 1, opacity: 1, reveal: 1 };

/** Recorrido de los deslizamientos, en fracciones del proyecto. */
const DISTANCE = 0.12;
const SMALLEST = 0.6;

/** Estado del clip en un instante de la timeline. Si no caben las dos animaciones, cede la de salida. */
export function clipMotion(
  clip: Pick<Clip, 'start' | 'duration' | 'animation'>,
  time: number,
): Motion {
  const { in: entry, out: exit } = clip.animation;
  const elapsed = time - clip.start;
  const entryTime = Math.min(entry?.duration ?? 0, clip.duration);
  if (entry && elapsed < entryTime) return motionAt(entry, elapsed / entryTime, 1);
  const left = clip.duration - elapsed;
  const exitTime = Math.min(exit?.duration ?? 0, clip.duration - entryTime);
  if (exit && left < exitTime) return motionAt(exit, left / exitTime, -1);
  return STILL;
}

/** Dirección en la que se mueve el clip. Al entrar viene del lado contrario; al salir, sigue. */
const DIRECTIONS: Partial<Record<TextAnimationType, readonly [number, number]>> = {
  'slide-up': [0, -1],
  'slide-down': [0, 1],
  'slide-left': [-1, 0],
  'slide-right': [1, 0],
};

/** `shown` va de 0, oculto, a 1. `side` es 1 al entrar y −1 al salir. */
function motionAt({ type }: TextAnimation, shown: number, side: 1 | -1): Motion {
  const progress = Math.min(1, Math.max(0, shown));
  if (type === 'type') return { ...STILL, reveal: progress };
  const eased = 1 - (1 - progress) ** 3;
  if (type === 'scale') {
    return {
      ...STILL,
      scale: SMALLEST + (1 - SMALLEST) * (side === 1 ? overshoot(progress) : eased),
      opacity: Math.min(1, progress * 2),
    };
  }
  const [x, y] = DIRECTIONS[type] ?? [0, 0];
  const away = (1 - eased) * DISTANCE * -side;
  // Sin sumar un cero negativo, que no sería el mismo valor.
  return { ...STILL, x: x * away + 0, y: y * away + 0, opacity: progress };
}

/** Se pasa un poco de largo y vuelve. */
const overshoot = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
