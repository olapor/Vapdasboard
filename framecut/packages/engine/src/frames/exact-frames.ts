import { LruCache } from '../lru-cache';
import { asSourceError } from './media-library';
import { TIME_TOLERANCE } from './video-source';
import type { FrameReader, TimedFrame } from './video-source';

/** Fotogramas guardados en total. En 4K, cada uno ocupa unos 12 MB. */
const CACHED = 16;
/** Tramo que se decodifica alrededor del fotograma pedido, en segundos, para poder ir de uno en uno. */
const AROUND = 0.17;
const NEIGHBOURS = 4;

export interface ClonableFrame extends TimedFrame {
  clone: () => this;
}

/** Acceso a cualquier instante, para buscar y para dibujar con la reproducción parada. */
export class ExactFrames<Frame extends ClonableFrame> {
  private readonly cache = new LruCache<{ assetId: string; frame: Frame }>(CACHED, ({ frame }) =>
    frame.close(),
  );
  /** Lecturas que siguen trayendo fotogramas vecinos después de haber entregado el pedido. */
  private readonly tails = new Map<string, AsyncIterator<Frame, unknown>>();

  constructor(private readonly open: (assetId: string) => Promise<FrameReader<Frame>>) {}

  /** Copia del fotograma visible en `time`. Quien la recibe debe cerrarla. */
  async get(assetId: string, time: number): Promise<Frame> {
    this.stopTail(assetId);
    try {
      return this.find(assetId, time)?.clone() ?? (await this.decode(assetId, time));
    } catch (error) {
      throw asSourceError(assetId, error);
    }
  }

  /** Aprovecha un fotograma ya decodificado por la reproducción. Se queda con una copia. */
  keep(assetId: string, frame: Frame): void {
    this.store(assetId, frame.clone());
  }

  clear(): void {
    for (const assetId of [...this.tails.keys()]) this.stopTail(assetId);
    this.cache.clear();
  }

  private find(assetId: string, time: number): Frame | undefined {
    const at = time + TIME_TOLERANCE;
    const found = this.cache.find(
      (item) =>
        item.assetId === assetId &&
        item.frame.timestamp <= at &&
        // El margen se resta para no tapar al siguiente cuando las marcas van redondeadas.
        item.frame.timestamp + item.frame.duration - TIME_TOLERANCE > at,
    );
    return found?.frame;
  }

  private store(assetId: string, frame: Frame): void {
    this.cache.set(`${assetId}@${frame.timestamp}`, { assetId, frame });
  }

  private async decode(assetId: string, time: number): Promise<Frame> {
    const reader = await this.open(assetId);
    const frames = reader.read(Math.max(0, time - AROUND));
    const before: Frame[] = [];
    let current: Frame | undefined;
    try {
      for (;;) {
        const result = await frames.next();
        const next = result.done ? undefined : result.value;
        if (current && (!next || next.timestamp > time + TIME_TOLERANCE)) {
          // Antes de guardarlo: la caché podría liberarlo mientras quien lo pidió no ha vuelto.
          const copy = current.clone();
          for (const frame of before) this.store(assetId, frame);
          before.length = 0;
          this.store(assetId, current);
          if (next) {
            this.store(assetId, next);
            void this.readTail(assetId, frames);
          }
          return copy;
        }
        if (!next) throw new Error('El vídeo no tiene fotogramas');
        if (current) before.push(current);
        if (before.length > NEIGHBOURS) before.shift()?.close();
        current = next;
      }
    } catch (error) {
      for (const frame of before) frame.close();
      current?.close();
      throw error;
    }
  }

  private async readTail(assetId: string, frames: AsyncIterator<Frame, unknown>): Promise<void> {
    this.tails.set(assetId, frames);
    try {
      for (let count = 1; count < NEIGHBOURS; count++) {
        const result = await frames.next();
        if (result.done) break;
        if (this.tails.get(assetId) !== frames) {
          result.value.close();
          break;
        }
        this.store(assetId, result.value);
      }
    } catch {
      // Era una lectura de más. Si el tramo está dañado, se avisará cuando se pida.
    }
    if (this.tails.get(assetId) === frames) this.tails.delete(assetId);
    void frames.return?.();
  }

  private stopTail(assetId: string): void {
    const frames = this.tails.get(assetId);
    this.tails.delete(assetId);
    void frames?.return?.();
  }
}
