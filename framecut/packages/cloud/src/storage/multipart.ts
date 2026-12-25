/** R2 exige que todas las partes midan lo mismo, salvo la última, y un mínimo de 5 MiB. */
export const PART_BYTES = 16 * 1024 ** 2;

export const partCount = (totalBytes: number) => Math.ceil(totalBytes / PART_BYTES);

export function partSize(totalBytes: number, partNumber: number): number {
  const count = partCount(totalBytes);
  if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > count) {
    throw new RangeError(`La parte ${partNumber} no existe: hay ${count}`);
  }
  return partNumber < count ? PART_BYTES : totalBytes - PART_BYTES * (count - 1);
}

export interface UploadedPart {
  partNumber: number;
  etag: string;
}

export function completeUploadBody(parts: readonly UploadedPart[]): string {
  const items = parts.map(({ partNumber, etag }) => {
    // Llega del navegador y se inserta en XML.
    if (!/^"?[0-9A-Za-z-]{1,128}"?$/.test(etag)) throw new TypeError('ETag no válido');
    return `<Part><PartNumber>${partNumber}</PartNumber><ETag>${etag}</ETag></Part>`;
  });
  return `<CompleteMultipartUpload>${items.join('')}</CompleteMultipartUpload>`;
}
