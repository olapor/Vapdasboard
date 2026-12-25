import { cx } from '@/ui/cx';

interface FrameShapeProps {
  width: number;
  height: number;
  background?: string;
  className?: string;
}

/** Rectángulo con las proporciones reales del fotograma, ajustado al hueco disponible. */
export function FrameShape({ width, height, background, className }: FrameShapeProps) {
  return (
    <div className={cx('@container-size grid place-items-center', className)}>
      <div
        className="outline outline-control"
        style={{
          aspectRatio: `${width} / ${height}`,
          width: `min(100cqw, calc(100cqh * ${width / height}))`,
          backgroundColor: background,
        }}
      />
    </div>
  );
}
