import { randomUUID } from 'node:crypto';

/** `originals`: lo que sube el usuario. `variants`: proxies y miniaturas. `exports`: vídeos terminados. */
export type ObjectFamily = 'originals' | 'variants' | 'exports';

/** La clave no lleva nada del usuario ni del archivo: una URL filtrada no revela de quién es. */
export const createObjectKey = (family: ObjectFamily) => `${family}/${randomUUID()}`;
