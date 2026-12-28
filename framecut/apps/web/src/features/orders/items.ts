import { PRODUCTS } from '@/features/shop/catalog';

/** Precio al mes con el cobro automático apagado. Encendido, mandan los precios de Stripe. */
export const PLAN_CENTS = { creator: 499, pro: 999, studio: 2499 } as const;

/** Lo que se puede pedir y su precio. El navegador solo manda el nombre. */
export const ORDER_ITEMS: ReadonlyMap<string, number | null> = new Map<string, number | null>([
  ...Object.entries(PLAN_CENTS).map(([id, cents]) => [`plan:${id}`, cents] as const),
  ...PRODUCTS.map(({ id, cents }) => [`shop:${id}`, cents] as const),
  ['channel:youtube', null],
  ['channel:tiktok', null],
]);
