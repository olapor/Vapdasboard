import { ExportError } from '@framecut/engine';
import type { StreamTargetChunk } from '@framecut/engine';

const BLOCK = 4 * 1024 ** 2;

/** Archivo en memoria que crece por bloques, sin volver a copiar lo ya escrito. */
export function createMemoryFile(limit: number, type: string) {
  const blocks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const writable = new WritableStream<StreamTargetChunk>({
    write({ data, position }) {
      size = Math.max(size, position + data.byteLength);
      if (size > limit) throw new ExportError('memory-limit');
      while (blocks.length * BLOCK < size) blocks.push(new Uint8Array(BLOCK));
      for (let read = 0; read < data.byteLength;) {
        const at = position + read;
        const part = data.subarray(read, read + BLOCK - (at % BLOCK));
        blocks[Math.floor(at / BLOCK)]?.set(part, at % BLOCK);
        read += part.byteLength;
      }
    },
  });
  const blob = () =>
    new Blob(
      blocks.map((block, index) => block.subarray(0, size - index * BLOCK)),
      { type },
    );
  return { writable, blob };
}
