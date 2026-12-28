import type { Page } from '@playwright/test';

export interface Probe {
  context: AudioContext;
  analyser: AnalyserNode;
}

/** Escucha lo que la aplicación manda a los altavoces, sin alterarlo. */
export const listen = (page: Page) =>
  page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      const [target] = args;
      if (target instanceof AudioDestinationNode) {
        const analyser = new AnalyserNode(this.context, { fftSize: 32768 });
        Reflect.apply(connect, this, [analyser]);
        Object.assign(window, { probe: { context: this.context, analyser } });
      }
      return Reflect.apply(connect, this, args) as AudioNode;
    } as typeof connect;
  });

/** Volumen de lo que va sonando durante unos segundos, según el reloj del sonido. */
export const envelope = (page: Page, seconds: number) =>
  page.evaluate(async (length) => {
    const probe = () => (window as unknown as { probe?: Probe }).probe;
    while (probe()?.context.state !== 'running') await new Promise(requestAnimationFrame);
    const { context, analyser } = probe()!;
    const samples = new Float32Array(analyser.fftSize);
    // Ventanas de 25 ms: once periodos justos del tono de prueba, para que el valor no baile.
    const size = Math.round((context.sampleRate * 11) / 440);
    const points = new Map<number, number>();
    const end = context.currentTime + length;
    while (context.currentTime < end) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      const now = Math.round(context.currentTime * context.sampleRate);
      analyser.getFloatTimeDomainData(samples);
      for (
        let start = Math.ceil((now - samples.length) / size) * size;
        start + size <= now;
        start += size
      ) {
        const from = start - (now - samples.length);
        const power = samples.slice(from, from + size).reduce((sum, x) => sum + x * x, 0) / size;
        const time = (start + size / 2) / context.sampleRate;
        if (!points.has(time)) points.set(time, Math.sqrt(power));
      }
    }
    return [...points].map(([time, volume]) => ({ time, volume })).sort((a, b) => a.time - b.time);
  }, seconds);
