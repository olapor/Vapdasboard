import { z } from 'zod';
import { create } from 'zustand';
import { createMeter } from './peaks';
import type { Meter, Peak } from './peaks';
import { connectChat } from './twitch-chat';
import type { ChatStatus, TwitchChat } from './twitch-chat';

export const MAX_CHANNELS = 4;
const MAX_PEAKS = 200;
const KEY = 'framecut-directos';

const savedSchema = z.object({
  channels: z
    .array(z.object({ name: z.string().max(25), startedAt: z.number().optional() }))
    .max(MAX_CHANNELS),
  peaks: z
    .array(
      z.object({
        ...{ id: z.string(), channel: z.string(), at: z.number() },
        ...{ rate: z.number(), usual: z.number() },
        mood: z.enum(['laughs', 'hype', 'clip', 'surprise', 'chat']),
        words: z.array(z.string()),
      }),
    )
    .max(MAX_PEAKS),
});

export interface LiveChannel {
  name: string;
  /** A qué hora empezó el directo, si se ha dicho: con ella se sabe el minuto de la grabación. */
  startedAt?: number | undefined;
}

interface LiveState {
  channels: LiveChannel[];
  /** Del más reciente al más antiguo. */
  peaks: Peak[];
  status: ChatStatus;
  bars: Record<string, { bars: number[]; rate: number }>;
}

export const useLive = create<LiveState>(() => ({
  ...{ channels: [], peaks: [], status: 'connecting', bars: {} },
}));

const meters = new Map<string, Meter>();
let chat: TwitchChat | undefined;
let clock: ReturnType<typeof setInterval> | undefined;

function save() {
  const { channels, peaks } = useLive.getState();
  try {
    localStorage.setItem(KEY, JSON.stringify({ channels, peaks }));
  } catch {
    // Sin espacio, o sin permiso: solo se pierde al cerrar.
  }
}

const addPeak = (peak: Peak) => {
  useLive.setState(({ peaks }) => ({
    peaks: [peak, ...peaks.filter(({ id }) => id !== peak.id)]
      .sort((a, b) => b.at - a.at)
      .slice(0, MAX_PEAKS),
  }));
  save();
};

function listen(name: string) {
  meters.set(name, createMeter(name, addPeak));
  chat ??= connectChat({
    onMessage: (channel, text) => meters.get(channel)?.hear(text, Date.now()),
    onStatus: (status) => useLive.setState({ status }),
  });
  chat.join(name);
  clock ??= setInterval(() => {
    const now = Date.now();
    const bars = Object.fromEntries(
      [...meters].map(([channel, meter]) => {
        meter.tick(now);
        return [channel, { bars: meter.bars(), rate: meter.rate() }];
      }),
    );
    useLive.setState({ bars });
  }, 1000);
}

/** Vuelve a escuchar los canales de la última vez. */
export function resumeLive(): void {
  if (chat || useLive.getState().channels.length > 0) return;
  let text: string | null = null;
  try {
    text = localStorage.getItem(KEY);
  } catch {
    return;
  }
  if (!text) return;
  try {
    const { channels, peaks } = savedSchema.parse(JSON.parse(text));
    useLive.setState({ channels, peaks });
    for (const { name } of channels) listen(name);
  } catch {
    // De otra versión: se empieza de cero.
  }
}

export function addChannel(name: string): void {
  const { channels } = useLive.getState();
  if (channels.length >= MAX_CHANNELS || channels.some((channel) => channel.name === name)) return;
  useLive.setState({ channels: [...channels, { name }] });
  listen(name);
  save();
}

export function removeChannel(name: string): void {
  meters.delete(name);
  chat?.leave(name);
  useLive.setState(({ channels }) => ({ channels: channels.filter((item) => item.name !== name) }));
  if (meters.size === 0) {
    chat?.close();
    clearInterval(clock);
    chat = clock = undefined;
  }
  save();
}

export function setStart(name: string, startedAt: number | undefined): void {
  useLive.setState(({ channels }) => ({
    channels: channels.map((channel) => (channel.name === name ? { name, startedAt } : channel)),
  }));
  save();
}

export function removePeaks(ids?: readonly string[]): void {
  useLive.setState(({ peaks }) => ({
    peaks: ids ? peaks.filter(({ id }) => !ids.includes(id)) : [],
  }));
  save();
}
