import { expect, it } from 'vitest';
import { ExportError } from '@framecut/engine';
import { createMemoryFile } from './memory-file';

const chunk = (position: number, ...bytes: number[]) => ({
  type: 'write' as const,
  position,
  data: new Uint8Array(bytes),
});

it('reúne trozos desordenados y entre bloques', async () => {
  const { writable, blob } = createMemoryFile(10_000_000, 'video/mp4');
  const writer = writable.getWriter();
  const edge = 4 * 1024 ** 2;
  await writer.write(chunk(edge - 2, 1, 2, 3, 4));
  await writer.write(chunk(0, 9));
  await writer.close();
  const bytes = new Uint8Array(await blob().arrayBuffer());
  expect(bytes.length).toBe(edge + 2);
  expect([bytes[0], ...bytes.slice(-5)]).toEqual([9, 0, 1, 2, 3, 4]);
});

it('avisa al llegar al límite', async () => {
  const writer = createMemoryFile(3, 'video/mp4').writable.getWriter();
  writer.closed.catch(() => undefined);
  await writer.write(chunk(0, 1, 2, 3));
  await expect(writer.write(chunk(3, 4))).rejects.toEqual(new ExportError('memory-limit'));
});
