import { describe, expect, it, vi } from 'vitest';
import { LruCache } from '../lru-cache';
import { ExactFrames } from './exact-frames';
import { FrameStream } from './frame-stream';
import type { FrameReader } from './video-source';

/** Vídeo de mentira que cuenta cuántos fotogramas siguen abiertos. */
function fakeVideo({ fps = 25, seconds = 4, keyframe = 1 } = {}) {
  const open = new Set<object>();
  let decoded = 0;
  const frame = (index: number) => {
    const handle = {};
    open.add(handle);
    const item = {
      timestamp: index / fps,
      duration: 1 / fps,
      close: () => void open.delete(handle),
      clone: () => frame(index),
    };
    return item;
  };
  type Frame = ReturnType<typeof frame>;
  const reader: FrameReader<Frame> = {
    read(time) {
      // Como el lector real: más allá del final, empieza por el último.
      let index = Math.min(Math.floor(time * fps + 0.01), seconds * fps - 1);
      let done = false;
      return {
        async next() {
          await Promise.resolve();
          if (done || index >= seconds * fps) return { done: true, value: undefined };
          decoded++;
          return { done: false, value: frame(index++) };
        },
        async return() {
          done = true;
          return { done: true, value: undefined };
        },
      };
    },
    keyframeAt: async (time) => Math.floor(time / keyframe) * keyframe,
  };
  return { reader, open, decoded: () => decoded };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

describe('FrameStream', () => {
  it('entrega cada fotograma exacto y no deja ninguno abierto', async () => {
    const video = fakeVideo();
    const stream = new FrameStream(Promise.resolve(video.reader), 1, 0.04);
    for (let i = 25; i < 100; i++) {
      expect((await stream.at(i / 25))?.timestamp).toBeCloseTo(i / 25);
      expect(video.open.size).toBeLessThanOrEqual(8);
    }
    // Pasado el final se mantiene el último.
    expect((await stream.at(9))?.timestamp).toBeCloseTo(3.96);
    stream.close();
    await settle();
    expect(video.open.size).toBe(0);
  });

  it('a cámara rápida descarta los fotogramas que nadie va a ver', async () => {
    const video = fakeVideo();
    const stream = new FrameStream(Promise.resolve(video.reader), 0, 0.4);
    await stream.primed();
    expect(video.decoded()).toBeGreaterThan(40);
    expect(video.open.size).toBeLessThanOrEqual(7);
    for (const time of [0, 0.4, 0.8, 1.2]) {
      expect((await stream.at(time))?.timestamp).toBeCloseTo(time);
    }
    stream.close();
  });

  it('a cámara lenta repite el mismo fotograma', async () => {
    const stream = new FrameStream(Promise.resolve(fakeVideo().reader), 0, 0.004);
    const seen = [];
    for (let i = 0; i < 20; i++) seen.push((await stream.at(i * 0.004))?.timestamp);
    expect(new Set(seen).size).toBe(2);
    stream.close();
  });

  it('sin esperar, da lo mejor que tenga y salta si se queda atrás', async () => {
    const video = fakeVideo({ seconds: 60 });
    const stream = new FrameStream(Promise.resolve(video.reader), 0, 0.04);
    expect(stream.peek(0)).toBeUndefined();
    await stream.primed();
    expect(stream.peek(0.04)?.timestamp).toBeCloseTo(0.04);
    const before = video.decoded();
    expect(stream.peek(40)?.timestamp).toBeLessThan(1); // Todavía lo anterior.
    await settle();
    expect(stream.peek(40)?.timestamp).toBeCloseTo(40);
    expect(video.decoded() - before).toBeLessThan(20);
    stream.close();
    await settle();
    expect(video.open.size).toBe(0);
  });

  it('mientras se pone al día no vuelve a empezar en cada imagen', async () => {
    const video = fakeVideo({ seconds: 60, keyframe: 5 });
    const read = vi.spyOn(video.reader, 'read');
    const stream = new FrameStream(Promise.resolve(video.reader), 0, 0.04);
    await stream.primed();
    for (let i = 0; i < 20; i++) {
      stream.peek(41 + i / 25);
      await Promise.resolve();
      await Promise.resolve();
    }
    expect(read).toHaveBeenCalledTimes(2);
    stream.close();
  });

  it('comunica un fallo de lectura en vez de quedarse esperando', async () => {
    const stream = new FrameStream(Promise.reject(new Error('roto')), 0, 0.04);
    await stream.primed();
    expect(stream.error).toBeInstanceOf(Error);
    await expect(stream.at(0)).rejects.toThrow('roto');
  });

  it('solo sigue adelante, y no con otra velocidad', () => {
    const stream = new FrameStream(Promise.resolve(fakeVideo().reader), 1, 0.04);
    expect(stream.reaches(1, 0.04)).toBe(true);
    expect(stream.reaches(0.9, 0.04)).toBe(false);
    expect(stream.reaches(1, 0.08)).toBe(false);
    expect(stream.reaches(30, 0.04)).toBe(false);
    stream.close();
  });
});

describe('ExactFrames', () => {
  it('avanzar y retroceder uno a uno sale de la caché', async () => {
    const video = fakeVideo();
    const frames = new ExactFrames(async () => video.reader);
    const at = async (index: number) => {
      const frame = await frames.get('v', index / 25);
      frame.close();
      return Math.round(frame.timestamp * 25);
    };
    expect(await at(50)).toBe(50);
    await settle();
    const before = video.decoded();
    expect([await at(49), await at(48), await at(51), await at(52)]).toEqual([49, 48, 51, 52]);
    expect(video.decoded()).toBe(before);
    expect(await at(0)).toBe(0);
    expect(await at(999)).toBe(99); // Más allá del final, el último.
    await settle();
    expect(video.open.size).toBeLessThanOrEqual(16);
    frames.clear();
    await settle();
    expect(video.open.size).toBe(0);
  });
});

it('LruCache libera lo menos usado, nunca lo recién añadido', () => {
  const release = vi.fn();
  const cache = new LruCache<string>(10, release);
  cache.set('a', 'A', 4);
  cache.set('b', 'B', 4);
  cache.get('a');
  cache.set('c', 'C', 4);
  expect(release.mock.calls).toEqual([['B']]);
  cache.set('enorme', 'E', 99);
  expect(cache.get('enorme')).toBe('E');
  expect(cache.get('a')).toBeUndefined();
  cache.replace('enorme', 'E2', 1);
  expect(release).not.toHaveBeenCalledWith('E');
  cache.clear();
  expect(release).toHaveBeenLastCalledWith('E2');
});
