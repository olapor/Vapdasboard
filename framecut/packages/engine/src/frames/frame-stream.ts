import { TIME_TOLERANCE } from './video-source';
import type { FrameReader, TimedFrame } from './video-source';

/** Fotogramas que se guardan por delante. Más dejarían sin memoria al decodificador del sistema. */
const AHEAD = 6;
/** Retraso, en segundos, a partir del cual compensa saltar al siguiente fotograma clave. */
const LATE = 0.5;

/**
 * Lectura de un clip hacia delante. `step` es lo que avanza el original en cada fotograma del
 * proyecto: los fotogramas que caen entre dos pasos se descartan sin ocupar sitio.
 */
export class FrameStream<Frame extends TimedFrame> {
  private readonly queue: Frame[] = [];
  private iterator: AsyncIterator<Frame, unknown> | undefined;
  private position: number;
  private ended = false;
  private closed = false;
  private failure: unknown;
  private jumping = false;
  /** Fotograma clave del último salto, para no repetirlo mientras se decodifica desde él. */
  private jumpedTo = -Infinity;
  private waiting: (() => void)[] = [];

  constructor(
    private readonly reader: Promise<FrameReader<Frame>>,
    private readonly start: number,
    readonly step: number,
  ) {
    this.position = start;
    void this.pump(start);
  }

  get error(): unknown {
    return this.failure;
  }

  /** El fotograma que se está mostrando. */
  get current(): Frame | undefined {
    return this.queue[0];
  }

  /** Si se puede llegar a `time` sin volver atrás ni dar un salto. */
  reaches(time: number, step: number): boolean {
    const jump = Math.max(2, 60 * step);
    return (
      Math.abs(step - this.step) < 1e-6 &&
      time > this.position - TIME_TOLERANCE &&
      time < this.position + jump
    );
  }

  /** El mejor fotograma disponible ya, aunque vaya retrasado. Sigue siendo propiedad de la lectura. */
  peek(time: number): Frame | undefined {
    this.advance(time);
    const [frame] = this.queue;
    if (frame && !this.covers(time) && time - frame.timestamp > LATE) void this.catchUp(time);
    return frame;
  }

  /** El fotograma exacto. Hay que pedirlos en orden. */
  async at(time: number): Promise<Frame | undefined> {
    for (;;) {
      this.advance(time);
      if (this.failure !== undefined) throw this.failure;
      if (this.closed || this.covers(time)) return this.queue[0];
      await this.change();
    }
  }

  /** Se resuelve cuando hay reserva suficiente para empezar a reproducir. */
  async primed(): Promise<void> {
    while (!this.isFull && !this.ended && !this.closed && this.failure === undefined) {
      await this.change();
    }
  }

  close(): void {
    this.closed = true;
    void this.iterator?.return?.();
    this.dropFrames();
    this.notify();
  }

  /** Lo que hay en cola es ya lo que toca ver en `time`, no algo anterior. */
  isCurrent(time: number): boolean {
    return this.covers(time);
  }

  private get isFull() {
    return this.queue.length >= AHEAD;
  }

  private covers(time: number): boolean {
    return this.ended || this.queue.length > 1 || (this.queue[0]?.timestamp ?? -Infinity) > time;
  }

  private advance(time: number): void {
    this.position = Math.max(this.position, time);
    let next = this.queue[1];
    while (next && next.timestamp <= time + TIME_TOLERANCE) {
      this.queue.shift()?.close();
      next = this.queue[1];
      this.notify();
    }
  }

  private async pump(from: number): Promise<void> {
    try {
      const iterator = (await this.reader).read(Math.max(0, from));
      this.iterator = iterator;
      // Puede haberse cerrado mientras se abría el archivo.
      while (!this.closed && this.iterator === iterator) {
        const result = await iterator.next();
        if (this.iterator !== iterator || this.closed) {
          if (!result.done) result.value.close();
          break;
        }
        if (result.done) {
          this.ended = true;
          break;
        }
        this.push(result.value);
        this.notify();
        while (this.isFull && !this.closed && this.iterator === iterator) await this.change();
      }
      await iterator.return?.();
    } catch (error) {
      this.failure = error ?? new Error('Fallo de lectura');
    }
    this.notify();
  }

  private push(frame: Frame): void {
    const last = this.queue.at(-1);
    // Ningún paso cae entre los dos: el anterior no se llegaría a ver.
    if (last && this.firstUse(last) === this.firstUse(frame)) this.queue.pop()?.close();
    this.queue.push(frame);
    this.advance(this.position);
  }

  /** Primer paso, contando desde el inicio, en el que ya se vería este fotograma. */
  private firstUse(frame: Frame): number {
    if (this.step <= 0) return frame.timestamp;
    const steps = (frame.timestamp - TIME_TOLERANCE - this.start) / this.step;
    return Math.max(0, Math.ceil(steps - 1e-6));
  }

  /** Salta al último fotograma clave si está más adelante de lo ya decodificado. */
  private async catchUp(time: number): Promise<void> {
    if (this.jumping || this.ended) return;
    this.jumping = true;
    try {
      const keyframe = await (await this.reader).keyframeAt(time);
      const reached = Math.max(this.jumpedTo, this.queue.at(-1)?.timestamp ?? -Infinity);
      if (keyframe === undefined || keyframe <= reached || this.closed) return;
      this.jumpedTo = keyframe;
      const previous = this.iterator;
      this.iterator = undefined;
      this.notify();
      void previous?.return?.();
      void this.pump(time);
    } catch (error) {
      this.failure = error;
    } finally {
      this.jumping = false;
    }
  }

  private dropFrames(): void {
    for (const frame of this.queue) frame.close();
    this.queue.length = 0;
  }

  private change(): Promise<void> {
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  private notify(): void {
    const waiting = this.waiting;
    this.waiting = [];
    for (const resolve of waiting) resolve();
  }
}
