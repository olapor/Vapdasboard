import { MediaError } from '@framecut/engine';
import type { MediaAnalysis } from '@framecut/engine';
import type { AnalyzeResponse } from './analyze.worker';

/** Un Worker por archivo: cancelar es terminarlo, y un fallo no afecta a los demás. */
export function analyzeInWorker(
  file: File,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<MediaAnalysis> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./analyze.worker.ts', import.meta.url), { type: 'module' });
    const finish = (settle: () => void) => {
      worker.terminate();
      signal.removeEventListener('abort', onAbort);
      settle();
    };
    const onAbort = () => finish(() => reject(signal.reason as Error));
    signal.addEventListener('abort', onAbort);
    worker.onmessage = ({ data }: MessageEvent<AnalyzeResponse>) => {
      if (data.type === 'progress') onProgress(data.fraction);
      else if (data.type === 'done') finish(() => resolve(data.analysis));
      else finish(() => reject(new MediaError(data.code, data.detail)));
    };
    // El Worker captura los errores de lectura; si aun así cae, suele ser por falta de memoria.
    worker.onerror = () => finish(() => reject(new MediaError('damaged')));
    worker.postMessage(file);
  });
}
