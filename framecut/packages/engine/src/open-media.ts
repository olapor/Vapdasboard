import {
  ADTS,
  BlobSource,
  FLAC,
  Input,
  MATROSKA,
  MP3,
  MP4,
  OGG,
  QTFF,
  WAVE,
  WEBM,
} from 'mediabunny';

/**
 * Lista explícita en lugar de `ALL_FORMATS`: esa incluye HLS, y un archivo de lista podría hacer que
 * el navegador pidiera direcciones externas elegidas por quien creó el archivo.
 */
const FORMATS = [MP4, QTFF, WEBM, MATROSKA, MP3, WAVE, OGG, FLAC, ADTS];

/** Abre un archivo leyendo solo los fragmentos necesarios. Hay que llamar a `dispose()`. */
export function openMedia(file: Blob): Input {
  return new Input({ source: new BlobSource(file), formats: FORMATS });
}
