export interface Container {
  /** Nombre del lector de FFmpeg, el único al que se le permite abrir el archivo. */
  demuxer: string;
  image: boolean;
  contentType: string;
}

const timed = (demuxer: string, contentType: string): Container => ({
  demuxer,
  image: false,
  contentType,
});
const still = (demuxer: string, contentType: string): Container => ({
  demuxer,
  image: true,
  contentType,
});

/** Cajas con las que puede empezar un MP4 o un MOV, además de `ftyp`. */
const QUICKTIME_BOXES = ['moov', 'mdat', 'wide', 'free', 'skip', 'pnot'];
const HEIC_BRANDS = ['heic', 'heix', 'heim', 'heis', 'hevc', 'mif1', 'msf1'];

/**
 * Identifica el archivo por sus primeros bytes. Es una lista cerrada: quedan fuera las listas de
 * reproducción (HLS, DASH, concat), que harían a FFmpeg abrir otros archivos o direcciones.
 */
export function sniffContainer(head: Uint8Array): Container | undefined {
  const text = (start: number, end: number) => String.fromCharCode(...head.subarray(start, end));
  const [a = 0, b = 0, c = 0, d = 0] = head;

  if (a === 0x89 && text(1, 4) === 'PNG') return still('png_pipe', 'image/png');
  if (a === 0xff && b === 0xd8 && c === 0xff) return still('jpeg_pipe', 'image/jpeg');
  if (text(0, 4) === 'GIF8') return still('gif', 'image/gif');
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return still('webp_pipe', 'image/webp');
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WAVE') return timed('wav', 'audio/wav');
  if (a === 0x1a && b === 0x45 && c === 0xdf && d === 0xa3) return timed('matroska', 'video/webm');
  if (text(0, 4) === 'fLaC') return timed('flac', 'audio/flac');
  if (text(0, 4) === 'OggS') return timed('ogg', 'audio/ogg');
  if (text(4, 8) === 'ftyp') {
    const brand = text(8, 12);
    if (brand === 'avif' || brand === 'avis') return still('mov', 'image/avif');
    // FFmpeg 6 no compone las teselas de un HEIC, así que no se puede comprobar.
    if (HEIC_BRANDS.includes(brand)) return undefined;
    return timed('mov', brand === 'qt  ' ? 'video/quicktime' : 'video/mp4');
  }
  if (QUICKTIME_BOXES.includes(text(4, 8))) return timed('mov', 'video/quicktime');
  if (text(0, 3) === 'ID3') return timed('mp3', 'audio/mpeg');
  // Sincronía de trama MPEG. Los dos bits de capa distinguen AAC (0) de MP3.
  if (a === 0xff && (b & 0xe0) === 0xe0) {
    return (b & 0xf6) === 0xf0 ? timed('aac', 'audio/aac') : timed('mp3', 'audio/mpeg');
  }
  return undefined;
}
