import { readFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { expect, test } from 'vitest';
import { benchmarkProject, exportSettings, plainProject } from './documents';
import { config, descendants, render } from './render-helpers';

/** Pulsos de reloj por segundo con los que Linux cuenta el procesador. */
const TICKS = 100;

/** Procesador consumido por los procesos que lanza `work`, por programa y en segundos. */
async function measureCpu(work: Promise<unknown>): Promise<Record<string, number>> {
  const seen = new Map<string, { name: string; ticks: number }>();
  const sample = async () => {
    for (const { pid, started, name } of await descendants(process.pid)) {
      const stat = await readFile(`/proc/${pid}/stat`, 'utf8').catch(() => '');
      const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
      const ticks = Number(fields[11] ?? 0) + Number(fields[12] ?? 0);
      if (ticks > 0) seen.set(`${pid}@${started}`, { name, ticks });
    }
  };
  const timer = setInterval(() => void sample(), 200);
  const own = process.cpuUsage();
  await work.finally(() => clearInterval(timer));
  const { user, system } = process.cpuUsage(own);
  const totals: Record<string, number> = { node: (user + system) / 1e6 };
  for (const { name, ticks } of seen.values()) {
    const program = name.startsWith('ff') ? 'ffmpeg' : 'chromium';
    totals[program] = (totals[program] ?? 0) + ticks / TICKS;
  }
  return totals;
}

test.runIf(process.env.RENDER_BENCH).each([
  ['un vídeo sin ajustes', plainProject],
  ['dos vídeos con color, transición y título', benchmarkProject],
])(
  'diez segundos a 1080p30: %s',
  async (_, createDocument) => {
    const document = await createDocument();
    const settings = exportSettings({
      width: 1920,
      height: 1080,
      frameRate: { num: 30, den: 1 },
      videoBitrate: 8_000_000,
    });
    const started = performance.now();
    const work = render(document, settings, { sources: ['hd30'] });
    const cpu = await measureCpu(work);
    const wall = (performance.now() - started) / 1000;
    const { peakMemory, bytes, seconds } = await work;
    const total = Object.values(cpu).reduce((sum, value) => sum + value, 0);
    const round = (value: number) => Math.round(value * 10) / 10;
    console.log({
      cores: availableParallelism(),
      preset: config.tools.preset,
      wallSeconds: round(wall),
      cpuSeconds: Object.fromEntries(Object.entries(cpu).map(([k, v]) => [k, round(v)])),
      cpuMinutesPerMinute: round(total / seconds),
      peakMemoryMB: Math.round(peakMemory / 1024 ** 2),
      megabits: round((bytes * 8) / seconds / 1e6),
    });
    expect(seconds).toBe(10);
  },
  300_000,
);
