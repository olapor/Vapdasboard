import { toFlicks, toPixels } from './scale';

/** Alto de una pista y su separación, en píxeles. */
export const TRACK_HEIGHT = 56;
export const TRACK_PITCH = TRACK_HEIGHT + 1;
/** Alto de la regla, que va encima de las pistas. */
export const RULER_HEIGHT = 24;
/** Aire antes del segundo cero, para poder agarrar el cabezal y el primer borde. */
export const LANE_PADDING = 12;
/** Distancia a la que actúa el imán. */
export const SNAP_PIXELS = 8;

export const timeToX = (time: number, zoom: number) => LANE_PADDING + toPixels(time, zoom);
export const xToTime = (x: number, zoom: number) => Math.max(0, toFlicks(x - LANE_PADDING, zoom));
