import Image from 'next/image';
import { cx } from '@/ui/cx';

interface ScreenshotProps {
  name: 'editor' | 'exportar' | 'movil';
  alt: string;
  width: number;
  height: number;
  sizes: string;
  priority?: boolean;
  className?: string;
}

/**
 * Capturas de la propia aplicación (`pnpm capturas`). Van en `public` y no importadas: así no se descargan
 * con lo que se guarda para trabajar sin conexión.
 */
export function Screenshot({ name, alt, priority = false, className, ...image }: ScreenshotProps) {
  return (
    <Image
      src={`/inicio/${name}.webp`}
      alt={alt}
      {...image}
      unoptimized
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      className={cx('h-auto w-full rounded-box border border-line', className)}
    />
  );
}
