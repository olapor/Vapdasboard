import type { Framing } from './graph';

interface Size {
  width: number;
  height: number;
}

/** Tamaño que ocupa una imagen en el proyecto con escala 1: lo que queda tras recortarla, ya encajado. */
export function framedSize(
  source: Size,
  frame: Size,
  { fit, crop }: Pick<Framing, 'fit' | 'crop'>,
): Size {
  if (fit === 'stretch') return { width: frame.width, height: frame.height };
  const width = source.width * (1 - crop.left - crop.right);
  const height = source.height * (1 - crop.top - crop.bottom);
  const choose = fit === 'cover' ? Math.max : Math.min;
  const ratio = choose(frame.width / width, frame.height / height);
  return { width: width * ratio, height: height * ratio };
}
