/** MP4 primero: es lo que graba Safari y lo que abre cualquier programa. */
const CANDIDATES = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1.42E028,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

/** Sin ninguno conocido, que elija el navegador. */
export const chooseMimeType = (isSupported: (type: string) => boolean): string | undefined =>
  CANDIDATES.find(isSupported);

/** `video/mp4;codecs=…` se queda en `video/mp4`. */
export const plainType = (mimeType: string): string =>
  mimeType.split(';')[0]?.trim().toLowerCase() || 'video/mp4';

const EXTENSIONS: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'video/x-matroska': 'mkv',
};

export const takeFileName = (name: string, mimeType: string): string =>
  `${name}.${EXTENSIONS[plainType(mimeType)] ?? 'mp4'}`;
