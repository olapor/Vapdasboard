import type { Icon } from '@/ui/icons';
import { CalendarDots, DeviceMobile, Quotes, Robot, YoutubeLogo } from '@/ui/icons';

interface ProductInfo {
  id: string;
  kind: 'course' | 'pack' | 'skills';
  cents: number;
  icon: Icon;
  tone: string;
}

export const CURRENCY = 'eur';

/** Lo que se ve. El contenido de pago está en la base de datos: este código es público. */
export const PRODUCTS = [
  {
    id: 'youtube',
    kind: 'course',
    cents: 699,
    icon: YoutubeLogo,
    tone: 'bg-edge text-on-edge',
  },
  {
    id: 'cortos',
    kind: 'course',
    cents: 499,
    icon: DeviceMobile,
    tone: 'bg-track-video text-[#04142e]',
  },
  { id: 'skills', kind: 'skills', cents: 499, icon: Robot, tone: 'bg-look text-[#1a0a3d]' },
  {
    id: 'ganchos',
    kind: 'pack',
    cents: 299,
    icon: Quotes,
    tone: 'bg-track-text text-on-text-clip',
  },
  {
    id: 'calendario',
    kind: 'pack',
    cents: 199,
    icon: CalendarDots,
    tone: 'bg-track-audio text-[#032417]',
  },
] as const satisfies readonly ProductInfo[];

export type Product = (typeof PRODUCTS)[number];

export const findProduct = (id: unknown): Product | undefined =>
  PRODUCTS.find((product) => product.id === id);

export const formatPrice = (cents: number, locale: string) =>
  new Intl.NumberFormat(locale, { style: 'currency', currency: CURRENCY }).format(cents / 100);
