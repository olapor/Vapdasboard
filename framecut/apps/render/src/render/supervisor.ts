import { RenderFailure } from '../failure';
import { treeMemory } from './memory';

export interface ProcessLimits {
  jobTimeoutSeconds: number;
  /** Tiempo máximo sin que llegue un fotograma ni avance el archivo. */
  stallTimeoutSeconds: number;
  /** Suma de Chromium y FFmpeg. */
  maxMemoryBytes: number;
}

export interface Supervisor {
  /** Se cancela desde fuera, o al pasarse de un límite. */
  signal: AbortSignal;
  abort: (reason: unknown) => void;
  watch: (pid: number) => void;
  progress: () => void;
  /** Mayor memoria observada, en bytes. */
  peakMemory: () => number;
  stop: () => void;
}

const CHECK_INTERVAL = 1000;

/** Vigila tiempo y memoria. En el contenedor hay además un límite de verdad; este da la causa. */
export function supervise(outer: AbortSignal, limits: ProcessLimits): Supervisor {
  const controller = new AbortController();
  const abort = (reason: unknown) => controller.abort(reason);
  const forward = () => abort(outer.reason);
  if (outer.aborted) forward();
  outer.addEventListener('abort', forward, { once: true });

  const pids: number[] = [];
  const started = performance.now();
  let advanced = started;
  let peak = 0;
  let measuring = false;

  const check = async () => {
    const now = performance.now();
    if (now - started > limits.jobTimeoutSeconds * 1000) abort(new RenderFailure('time-exceeded'));
    if (now - advanced > limits.stallTimeoutSeconds * 1000) abort(new RenderFailure('stalled'));
    if (measuring || pids.length === 0) return;
    measuring = true;
    const bytes = await treeMemory(pids).finally(() => (measuring = false));
    if (bytes === undefined) return;
    peak = Math.max(peak, bytes);
    if (bytes > limits.maxMemoryBytes) abort(new RenderFailure('memory-exceeded', `${bytes} B`));
  };
  const timer = setInterval(() => void check().catch(abort), CHECK_INTERVAL);

  return {
    signal: controller.signal,
    abort,
    watch: (pid) => void pids.push(pid),
    progress: () => (advanced = performance.now()),
    peakMemory: () => peak,
    stop() {
      clearInterval(timer);
      outer.removeEventListener('abort', forward);
    },
  };
}
