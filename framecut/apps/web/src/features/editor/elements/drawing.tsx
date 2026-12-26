import type { Element } from '@framecut/core';
import type { MediaAnalysis } from '@framecut/engine';
import type { Drawing } from './paths';
import { shapeDrawing } from './shapes';
import { stickerDrawing } from './stickers';

/** Lado mayor de la imagen que entra en el vídeo. Con más, una pegatina ampliada no mejora. */
const IMAGE_SIZE = 1200;
const THUMBNAIL_SIZE = 240;

export function drawingOf(element: Element): Drawing | undefined {
  if (element.kind === 'shape') return shapeDrawing(element);
  return element.kind === 'sticker' ? stickerDrawing(element.name) : undefined;
}

/** Espacio que ocupa un dibujo, con la mitad del borde que queda por fuera. */
function bounds({ width, height, strokes }: Drawing) {
  // Las esquinas en punta sobresalen más que medio borde, salvo que se redondeen, como aquí.
  const margin = strokes.length === 1 ? (strokes[0]?.width ?? 0) / 2 : 0;
  return { x: -margin, y: -margin, width: width + margin * 2, height: height + margin * 2 };
}

export function DrawingPicture({ drawing }: { drawing: Drawing }) {
  const { x, y, width, height } = bounds(drawing);
  return (
    <svg viewBox={`${x} ${y} ${width} ${height}`} aria-hidden="true" className="size-full p-3">
      {drawing.strokes.map((stroke, index) => (
        <path
          key={index}
          d={stroke.d}
          fill={stroke.fill ?? 'none'}
          stroke={stroke.stroke}
          strokeWidth={stroke.width}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}

/** El dibujo como imagen con transparencia, igual que si el usuario importara un PNG. */
export async function drawImage(drawing: Drawing, name: string) {
  const image = render(drawing, IMAGE_SIZE);
  const file = new File([await image.convertToBlob({ type: 'image/png' })], `${name}.png`, {
    type: 'image/png',
  });
  const analysis: MediaAnalysis = {
    asset: {
      kind: 'image',
      name,
      bytes: file.size,
      width: image.width,
      height: image.height,
    },
    thumbnail: await render(drawing, THUMBNAIL_SIZE).convertToBlob({ type: 'image/png' }),
    peaks: null,
    droppedAudioCodec: null,
  };
  return { file, analysis };
}

function render(drawing: Drawing, size: number): OffscreenCanvas {
  const box = bounds(drawing);
  const scale = size / Math.max(box.width, box.height);
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(box.width * scale)),
    Math.max(1, Math.round(box.height * scale)),
  );
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Sin lienzo 2D');
  context.scale(scale, scale);
  context.translate(-box.x, -box.y);
  context.lineJoin = 'round';
  context.lineCap = 'round';
  for (const { d, fill, stroke, width = 1 } of drawing.strokes) {
    const path = new Path2D(d);
    if (fill) {
      context.fillStyle = fill;
      context.fill(path);
    }
    if (stroke) {
      context.strokeStyle = stroke;
      context.lineWidth = width;
      context.stroke(path);
    }
  }
  return canvas;
}
