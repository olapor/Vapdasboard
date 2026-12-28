/**
 * Tamaño de una imagen según su cabecera, para servidores sin FFmpeg. `undefined` si está cortada o no
 * cuadra. No la decodifica: eso lo hace el navegador de quien la abre. En un JPEG no aplica el giro EXIF.
 */
export function readImageSize(
  file: Uint8Array,
  contentType: string,
): { width: number; height: number } | undefined {
  try {
    const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
    const size = READERS[contentType]?.(view);
    return size && size.width > 0 && size.height > 0 ? size : undefined;
  } catch (error) {
    if (error instanceof RangeError) return undefined; // Se acaba antes de tiempo.
    throw error;
  }
}

interface Size {
  width: number;
  height: number;
}

const text = (view: DataView, start: number, length: number) =>
  Array.from({ length }, (_, index) => String.fromCharCode(view.getUint8(start + index))).join('');

const READERS: Record<string, (view: DataView) => Size | undefined> = {
  'image/png': (view) => {
    if (text(view, 12, 4) !== 'IHDR' || text(view, view.byteLength - 8, 4) !== 'IEND') return;
    return { width: view.getUint32(16), height: view.getUint32(20) };
  },
  'image/gif': (view) => ({ width: view.getUint16(6, true), height: view.getUint16(8, true) }),
  'image/jpeg': readJpeg,
  'image/webp': readWebp,
  'image/avif': (view) => findSpatialExtents(view, 0, view.byteLength, 0),
};

function readJpeg(view: DataView): Size | undefined {
  let position = 2;
  while (view.getUint8(position) === 0xff) {
    const marker = view.getUint8(position + 1);
    // Los marcos (SOF) son C0-CF, salvo tres códigos con otro uso.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: view.getUint16(position + 5), width: view.getUint16(position + 7) };
    }
    // Un marcador puede ir precedido de relleno.
    position += marker === 0xff ? 1 : 2 + view.getUint16(position + 2);
  }
  return undefined;
}

function readWebp(view: DataView): Size | undefined {
  if (view.getUint32(4, true) + 8 > view.byteLength) return undefined;
  const uint24 = (at: number) => view.getUint16(at, true) | (view.getUint8(at + 2) << 16);
  switch (text(view, 12, 4)) {
    case 'VP8X':
      return { width: uint24(24) + 1, height: uint24(27) + 1 };
    case 'VP8 ':
      return {
        width: view.getUint16(26, true) & 0x3fff,
        height: view.getUint16(28, true) & 0x3fff,
      };
    case 'VP8L': {
      const bits = view.getUint32(21, true);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    default:
      return undefined;
  }
}

/** Cajas que solo contienen otras, con lo que ocupa su cabecera. */
const CONTAINERS: Record<string, number> = { meta: 12, iprp: 8, ipco: 8 };

/** La caja `ispe` lleva el tamaño. Con varias (miniaturas, teselas) cuenta la mayor. */
function findSpatialExtents(
  view: DataView,
  start: number,
  end: number,
  depth: number,
): Size | undefined {
  let largest: Size | undefined;
  for (let position = start; position + 8 <= end;) {
    const length = view.getUint32(position);
    const type = text(view, position + 4, 4);
    if (length < 8 || position + length > end) break;
    const header = CONTAINERS[type];
    const found =
      type === 'ispe'
        ? { width: view.getUint32(position + 12), height: view.getUint32(position + 16) }
        : header && depth < 4
          ? findSpatialExtents(view, position + header, position + length, depth + 1)
          : undefined;
    if (found && (!largest || found.width * found.height > largest.width * largest.height)) {
      largest = found;
    }
    position += length;
  }
  return largest;
}
