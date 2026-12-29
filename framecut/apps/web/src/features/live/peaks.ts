/** Por qué salta un pico. */
export type Mood = 'laughs' | 'hype' | 'clip' | 'surprise' | 'chat';

export interface Peak {
  id: string;
  channel: string;
  /** Cuándo empezó a acelerarse el chat, en milisegundos de reloj. */
  at: number;
  /** Mensajes por minuto en lo más alto, y lo normal en ese canal justo antes. */
  rate: number;
  usual: number;
  mood: Mood;
  /** Lo que más se repetía. */
  words: string[];
}

/** Segundos de cada barra. */
export const BUCKET = 5;
/** Barras que se guardan: cinco minutos. */
export const BUCKETS = 60;
/** Barras que miden el ritmo de ahora. */
const WINDOW = 2;
/** Antes de esto no se sabe qué es normal. */
const WARM_UP = 9;
/** Mensajes por minuto por debajo de los cuales no hay pico: dos personas hablando no lo son. */
const LEAST = 30;
const TIMES = 2.2;
/** Un pico acaba cuando el chat vuelve cerca de lo normal, o a los dos minutos. */
const CALM = 1.4;
const LONGEST = 120_000;
/** El chat reacciona tarde: lo bueno pasó un poco antes. */
const REACTION = 8_000;

const MOODS: readonly [Mood, RegExp][] = [
  ['clip', /^(clip|clipea|clipeen|clipealo|clipped|clipit)$/],
  [
    'laughs',
    /^(j[aeij]{2,}\w*|ja(ja)+\w*|(ha){2,}\w*|lol|lmao|xd+|k?ek\w+|lul\w*|omegalul|icant|kkk+)$/,
  ],
  ['surprise', /^(wtf|omg|que|what|no|wow|dios|madre|pog\w*|monkas\w*)$/],
  ['hype', /^(w+|gg|ez|vamos+|letsgo+|go+l+|goat|crack|hype\w*|sheesh|insane|increible)$/],
];
const COMMON = new Set(
  'que los las una con por para del pero como esta este eso the and you for this that with'.split(
    ' ',
  ),
);
const plain = (word: string) =>
  word
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

/** Qué predomina en los mensajes, y las palabras que más gente repite. */
export function readMood(messages: readonly string[]): { mood: Mood; words: string[] } {
  const moods = new Map<Mood, number>();
  const words = new Map<string, { shown: string; count: number }>();
  for (const message of messages) {
    const parts = message.split(/\s+/);
    // Cada mensaje cuenta una vez: quien pega veinte emotes no son veinte personas.
    const seen = new Set<string>();
    const felt = new Set<Mood>();
    for (const part of parts) {
      const key = plain(part);
      if (key === '' || seen.has(key)) continue;
      seen.add(key);
      const mood = MOODS.find(([, test]) => test.test(key))?.[0];
      if (mood) felt.add(mood);
      if (key.length < 2 || key.length > 24 || COMMON.has(key)) continue;
      const known = words.get(key);
      if (known) known.count++;
      else words.set(key, { shown: part.slice(0, 24), count: 1 });
    }
    for (const mood of felt) moods.set(mood, (moods.get(mood) ?? 0) + 1);
  }
  const [best] = [...moods].sort((a, b) => b[1] - a[1]);
  return {
    mood: best && best[1] >= Math.max(3, messages.length * 0.12) ? best[0] : 'chat',
    words: [...words.values()]
      .filter(({ count }) => count >= 3)
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)
      .map(({ shown }) => shown),
  };
}

export interface Meter {
  /** Apunta un mensaje. */
  hear: (text: string, at: number) => void;
  /** Avanza el reloj aunque nadie escriba. */
  tick: (now: number) => void;
  /** Mensajes de cada barra, de la más antigua a la de ahora. */
  bars: () => number[];
  rate: () => number;
}

/** Mide el ritmo del chat de un canal y avisa cuando se dispara. Un aviso se repite, con el mismo `id`, si el pico crece. */
export function createMeter(
  channel: string,
  onPeak: (peak: Peak) => void,
  createId: () => string = () => crypto.randomUUID(),
): Meter {
  let current = 0;
  let started = 0;
  let clock = 0;
  let counts: number[] = [];
  let recent: { text: string; at: number }[] = [];
  let peak: Peak | undefined;
  const perMinute = (count: number, buckets: number) => (count * 60) / (BUCKET * buckets);

  const advance = (now: number) => {
    clock = now;
    const bucket = Math.floor(now / (BUCKET * 1000));
    if (counts.length === 0) {
      counts = [0];
      current = started = bucket;
    }
    if (bucket <= current) return;
    counts.push(...Array.from({ length: Math.min(BUCKETS, bucket - current) }, () => 0));
    counts = counts.slice(-BUCKETS);
    current = bucket;
  };
  const rate = () => {
    const last = counts.slice(-WINDOW);
    // La barra de ahora está a medias: cuenta solo el tiempo que lleva.
    const elapsed = Math.max(0.2, clock / (BUCKET * 1000) - current);
    return perMinute(
      last.reduce((sum, count) => sum + count, 0),
      last.length - 1 + Math.min(1, elapsed),
    );
  };
  /** Lo habitual, sin contar lo de ahora mismo. */
  const usual = () => {
    const before = counts.slice(0, -WINDOW).sort((a, b) => a - b);
    return perMinute(before[Math.floor(before.length / 2)] ?? 0, 1);
  };

  const check = (now: number) => {
    const fast = rate();
    if (peak) {
      if (fast < peak.usual * CALM || fast < LEAST / 2 || now - peak.at > LONGEST) peak = undefined;
      else if (fast > peak.rate * 1.15) {
        peak = { ...peak, rate: Math.round(fast), ...readMood(recent.map(({ text }) => text)) };
        onPeak(peak);
      }
      return;
    }
    if (current - started < WARM_UP) return;
    const normal = usual();
    if (fast < LEAST || fast < normal * TIMES) return;
    peak = {
      ...{ id: createId(), channel, at: now - REACTION },
      ...{ rate: Math.round(fast), usual: Math.round(normal) },
      ...readMood(recent.map(({ text }) => text)),
    };
    onPeak(peak);
  };

  return {
    hear(text, at) {
      advance(at);
      counts.push((counts.pop() ?? 0) + 1);
      recent.push({ text, at });
      const from = at - WINDOW * BUCKET * 1000;
      if (recent.length > 40 || (recent[0]?.at ?? at) < from) {
        recent = recent.filter((message) => message.at >= from).slice(-400);
      }
      check(at);
    },
    tick(now) {
      advance(now);
      check(now);
    },
    bars: () => [...Array.from({ length: BUCKETS - counts.length }, () => 0), ...counts],
    rate,
  };
}
