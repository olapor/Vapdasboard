/** Parte de la imagen, desde cada esquina superior, donde se busca el color del fondo. */
const CORNER = 0.08;
/** Diferencia entre canales a partir de la cual un color no es un gris. */
const VIVID = 50;

/**
 * Color del fondo de una miniatura, si sus esquinas superiores tienen uno vivo: en un plano con croma
 * casi nunca hay nada delante de ellas. `undefined` si no parece un croma.
 */
export async function findKeyColor(url: string): Promise<string | undefined> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const { naturalWidth: width, naturalHeight: height } = image;
  const context = new OffscreenCanvas(width, height).getContext('2d');
  if (!context) return undefined;
  context.drawImage(image, 0, 0);
  const side = Math.max(1, Math.round(Math.min(width, height) * CORNER));
  const colors = [0, width - side]
    .map((x) => average(context.getImageData(x, 0, side, side).data))
    .filter((color) => Math.max(...color) - Math.min(...color) >= VIVID);
  const [color] = colors.sort((a, b) => spread(b) - spread(a));
  return color && `#${color.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

const spread = (color: number[]) => Math.max(...color) - Math.min(...color);

function average(data: Uint8ClampedArray): number[] {
  const sums = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    for (let channel = 0; channel < 3; channel++) {
      sums[channel] = (sums[channel] ?? 0) + (data[i + channel] ?? 0);
    }
  }
  return sums.map((sum) => Math.round(sum / (data.length / 4)));
}
