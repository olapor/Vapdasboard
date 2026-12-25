import type { AudioSegment } from '@framecut/core';
import type { SourceProblem } from '@framecut/engine';
import type { MixRequest, MixResponse } from './audio.worker';

/** Muestras de cada bloque: una décima de segundo a 48 kHz. */
const BLOCK = 4800;
/** Segundos de sonido programados por delante. Cubre los parones de la interfaz. */
const LOOKAHEAD = 1;
/** Bloques listos antes de arrancar. */
const PRIMED = 3;
/** Al editar, lo que suene antes de este margen, en segundos, ya no da tiempo a cambiarlo. */
const REACTION = 0.12;

interface Block {
  /** Petición vigente. Las respuestas a peticiones anteriores se descartan. */
  request: number;
  /** Aún no ha llegado la respuesta a esa petición. */
  waiting: boolean;
  start: number;
  mix?: MixResponse;
  source?: AudioBufferSourceNode;
}

export interface AudioOutputOptions {
  onProblems: (problems: SourceProblem[]) => void;
}

/**
 * Reproduce la mezcla del proyecto con bloques encadenados sobre el reloj de `AudioContext`, que es
 * el que manda: la imagen pregunta aquí qué instante está sonando.
 */
export class AudioOutput {
  private readonly worker = new Worker(new URL('./audio.worker.ts', import.meta.url), {
    type: 'module',
  });
  private context: AudioContext | undefined;
  private master: GainNode | undefined;
  private muted = false;
  private segments: AudioSegment[] = [];
  private requests = 0;
  /** Los clips han cambiado mientras había bloques pedidos. */
  private outdated = false;
  private run: Run | undefined;

  constructor(private readonly options: AudioOutputOptions) {
    this.worker.onmessage = ({ data }: MessageEvent<MixResponse>) => this.receive(data);
    this.worker.onerror = (event) => {
      console.error('Ha fallado la mezcla de sonido', event.message);
      this.run?.unblock();
    };
  }

  /**
   * Enciende la salida. Debe llamarse durante una pulsación: los navegadores no dejan sonar a una
   * página con la que nadie ha interactuado.
   */
  async open(sampleRate: number): Promise<void> {
    if (this.context?.sampleRate !== sampleRate) {
      void this.context?.close();
      this.context = new AudioContext({ sampleRate, latencyHint: 'interactive' });
      this.master = this.context.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.master.connect(this.context.destination);
      this.sendSegments();
    }
    await this.context.resume();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    // Un cambio brusco de volumen se oye como un chasquido.
    if (this.context) {
      this.master?.gain.setTargetAtTime(muted ? 0 : 1, this.context.currentTime, 0.008);
    }
  }

  /** Cambia lo que suena. Si se está reproduciendo, sustituye lo que aún no ha sonado. */
  setSegments(segments: AudioSegment[]): void {
    this.segments = segments;
    this.sendSegments();
    this.refresh();
  }

  /**
   * Vuelve a pedir lo que aún no ha sonado, pero nunca antes de recibir lo ya pedido. Al arrastrar un
   * volumen hay decenas de cambios por segundo: descartando siempre lo anterior, no llegaría a sonar nada.
   */
  private refresh(): void {
    const { run, context } = this;
    if (!run || !context) return;
    this.outdated = [...run.blocks.values()].some((block) => block.waiting);
    if (this.outdated) return;
    for (const block of run.blocks.values()) {
      const time = run.timeOf(block.start);
      if (time === undefined || time > context.currentTime + REACTION) this.request(block);
    }
  }

  /** Prepara el sonido desde `from`, en segundos de la timeline. */
  prepare(from: number): Promise<void> {
    this.stop();
    this.outdated = false;
    const { context, master } = this;
    if (!context || !master) return Promise.reject(new Error('La salida de sonido está cerrada'));
    this.run = new Run(context, master, Math.round(from * context.sampleRate));
    this.pump();
    return this.run.primed;
  }

  /** Empieza a sonar lo preparado. */
  start(): void {
    const { run, context } = this;
    if (!run || !context) return;
    // En una muestra exacta: si no, los bloques no encajarían entre sí.
    run.startsAt = Math.ceil((context.currentTime + 0.05) * context.sampleRate);
    for (const block of run.blocks.values()) run.schedule(block);
    run.timer = setInterval(() => this.pump(), 100);
  }

  /** Instante de la timeline, en segundos, que se está oyendo ahora. */
  position(): number | undefined {
    const { run, context } = this;
    if (run?.startsAt === undefined || !context) return undefined;
    // Con auriculares inalámbricos, lo que ya se ha entregado tarda en oírse.
    const heard = context.currentTime - (context.outputLatency || context.baseLatency || 0);
    run.heard = Math.max(run.heard, run.from + heard * context.sampleRate - run.startsAt);
    return run.heard / context.sampleRate;
  }

  /** El sistema puede cortar el sonido, p. ej. al entrar una llamada. */
  get interrupted(): boolean {
    return this.context !== undefined && this.context.state !== 'running';
  }

  stop(): void {
    this.run?.stop();
    this.run = undefined;
  }

  dispose(): void {
    this.stop();
    this.worker.terminate();
    void this.context?.close();
    this.context = undefined;
  }

  private sendSegments(): void {
    const sampleRate = this.context?.sampleRate;
    if (sampleRate) this.post({ type: 'segments', segments: this.segments, sampleRate });
  }

  private post(request: MixRequest): void {
    this.worker.postMessage(request);
  }

  /** Pide los bloques que faltan hasta cubrir la antelación y olvida los que ya han sonado. */
  private pump(): void {
    const { run, context } = this;
    if (!run || !context) return;
    const now = run.startsAt === undefined ? run.from : run.sampleAt(context.currentTime);
    for (const [start] of run.blocks) if (start + BLOCK < now) run.blocks.delete(start);
    while (run.next < now + LOOKAHEAD * context.sampleRate) {
      const block: Block = { request: 0, waiting: false, start: run.next };
      run.blocks.set(block.start, block);
      run.next += BLOCK;
      this.request(block);
    }
  }

  private request(block: Block): void {
    block.request = ++this.requests;
    block.waiting = true;
    this.post({ type: 'mix', id: block.request, start: block.start, count: BLOCK });
  }

  private receive(mix: MixResponse): void {
    const { run } = this;
    const block = run && [...run.blocks.values()].find((item) => item.request === mix.id);
    if (!run || !block) return;
    block.mix = mix;
    block.waiting = false;
    if (mix.problems.length > 0) this.options.onProblems(mix.problems);
    if (run.startsAt === undefined) run.checkPrimed();
    else run.schedule(block);
    if (this.outdated) this.refresh();
  }
}

/** Una reproducción, desde que se pulsa hasta que se para. Posiciones en muestras. */
class Run {
  readonly blocks = new Map<number, Block>();
  readonly primed: Promise<void>;
  /** Muestra del `AudioContext` en la que empieza a sonar `from`. */
  startsAt: number | undefined;
  heard: number;
  next: number;
  timer: ReturnType<typeof setInterval> | undefined;
  unblock: () => void = () => undefined;
  private readonly gain: GainNode;

  constructor(
    private readonly context: AudioContext,
    output: AudioNode,
    readonly from: number,
  ) {
    this.next = from;
    this.heard = from;
    this.gain = context.createGain();
    this.gain.connect(output);
    this.primed = new Promise((resolve) => {
      this.unblock = resolve;
    });
  }

  checkPrimed(): void {
    if ([...this.blocks.values()].slice(0, PRIMED).every((block) => block.mix)) this.unblock();
  }

  sampleAt(contextTime: number): number {
    return this.from + contextTime * this.context.sampleRate - (this.startsAt ?? 0);
  }

  /** Momento del `AudioContext`, en segundos, en el que suena una muestra de la timeline. */
  timeOf(sample: number): number | undefined {
    if (this.startsAt === undefined) return undefined;
    return (this.startsAt + sample - this.from) / this.context.sampleRate;
  }

  schedule(block: Block): void {
    const { context } = this;
    const time = this.timeOf(block.start);
    if (!block.mix || time === undefined) return;
    const late = Math.max(0, context.currentTime - time);
    if (late * context.sampleRate >= BLOCK) return;
    const buffer = context.createBuffer(2, BLOCK, context.sampleRate);
    buffer.copyToChannel(block.mix.left as Float32Array<ArrayBuffer>, 0);
    buffer.copyToChannel(block.mix.right as Float32Array<ArrayBuffer>, 1);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.gain);
    source.start(time + late, late);
    block.source?.stop(time + late);
    block.source = source;
  }

  stop(): void {
    clearInterval(this.timer);
    this.unblock();
    // Un corte seco se oye como un chasquido.
    const { currentTime } = this.context;
    this.gain.gain.setTargetAtTime(0, currentTime, 0.004);
    for (const { source } of this.blocks.values()) source?.stop(currentTime + 0.03);
    setTimeout(() => this.gain.disconnect(), 100);
    this.blocks.clear();
  }
}
