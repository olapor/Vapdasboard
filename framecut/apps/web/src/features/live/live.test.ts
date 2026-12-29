import { describe, expect, it } from 'vitest';
import { BUCKETS, createMeter, readMood } from './peaks';
import type { Peak } from './peaks';
import { channelName, parseLine } from './twitch-chat';

/** Un chat con ese número de mensajes por segundo en cada tramo de segundos. */
function play(parts: { seconds: number; perSecond: number; text?: string }[]) {
  const peaks = new Map<string, Peak>();
  let count = 0;
  const meter = createMeter(
    'canal',
    (peak) => peaks.set(peak.id, peak),
    () => String(++count),
  );
  let now = 1_700_000_000_000;
  for (const { seconds, perSecond, text = 'hola a todos' } of parts) {
    for (let second = 0; second < seconds; second++) {
      for (let index = 0; index < perSecond; index++) meter.hear(text, now + index);
      now += 1000;
      meter.tick(now);
    }
  }
  return { peaks: [...peaks.values()], meter, start: 1_700_000_000_000 };
}

describe('createMeter', () => {
  it('avisa una sola vez de cada subida, un poco antes de que reaccione el chat', () => {
    const { peaks, start } = play([
      { seconds: 90, perSecond: 1 },
      { seconds: 12, perSecond: 8, text: 'JAJAJA qué bueno' },
      { seconds: 60, perSecond: 1 },
    ]);
    expect(peaks).toHaveLength(1);
    expect(peaks[0]).toMatchObject({ channel: 'canal', mood: 'laughs', usual: 60 });
    expect(peaks[0]?.rate).toBeGreaterThan(200);
    const at = ((peaks[0]?.at ?? 0) - start) / 1000;
    expect(at).toBeGreaterThan(80);
    expect(at).toBeLessThan(92);
  });

  it('un chat rápido pero constante no es un pico', () => {
    expect(play([{ seconds: 200, perSecond: 12 }]).peaks).toEqual([]);
  });

  it('dos personas hablando en un chat vacío tampoco', () => {
    const quiet = [
      { seconds: 120, perSecond: 0 },
      { seconds: 4, perSecond: 1 },
    ];
    expect(play(quiet).peaks).toEqual([]);
  });

  it('no avisa hasta saber qué es lo normal, y luego distingue dos picos', () => {
    expect(
      play([
        { seconds: 30, perSecond: 1 },
        { seconds: 10, perSecond: 9 },
      ]).peaks,
    ).toEqual([]);
    const two = play([
      { seconds: 90, perSecond: 1 },
      { seconds: 10, perSecond: 9 },
      { seconds: 60, perSecond: 1 },
      { seconds: 10, perSecond: 9 },
    ]);
    expect(two.peaks).toHaveLength(2);
  });

  it('da siempre las mismas barras', () => {
    expect(play([{ seconds: 7, perSecond: 1 }]).meter.bars()).toHaveLength(BUCKETS);
    expect(play([{ seconds: 900, perSecond: 1 }]).meter.bars()).toHaveLength(BUCKETS);
  });
});

describe('readMood', () => {
  it('reconoce de qué va la reacción y qué se repite', () => {
    expect(readMood(['clip', 'CLIP!!', 'clipealo ya', 'jaja'])).toMatchObject({ mood: 'clip' });
    expect(readMood(Array(5).fill('W W W W')).mood).toBe('hype');
    expect(readMood(Array(5).fill('KEKW'))).toEqual({ mood: 'laughs', words: ['KEKW'] });
    expect(readMood(['buenas', 'qué tal', 'saludos'])).toEqual({ mood: 'chat', words: [] });
  });
});

describe('chat de Twitch', () => {
  it('acepta el nombre o la dirección', () => {
    expect(channelName(' @Ibai ')).toBe('ibai');
    expect(channelName('https://www.twitch.tv/Ibai?ref=1')).toBe('ibai');
    expect(channelName('m.twitch.tv/auron_play/videos')).toBe('auron_play');
    expect(channelName('hola que tal')).toBeUndefined();
    expect(channelName('')).toBeUndefined();
  });

  it('entiende las líneas que importan', () => {
    expect(parseLine(':ana!ana@ana.tmi.twitch.tv PRIVMSG #ibai :hola: qué tal')).toEqual({
      ...{ type: 'message', channel: 'ibai', text: 'hola: qué tal' },
    });
    expect(parseLine(':a!a@a PRIVMSG #ibai :\u0001ACTION baila\u0001')).toMatchObject({
      text: 'baila',
    });
    expect(parseLine('PING :tmi.twitch.tv')).toEqual({ type: 'ping', text: ':tmi.twitch.tv' });
    expect(parseLine(':a!a@a JOIN #ibai')).toEqual({ type: 'joined', channel: 'ibai' });
    expect(parseLine(':tmi.twitch.tv RECONNECT')).toEqual({ type: 'reconnect' });
    expect(parseLine(':tmi.twitch.tv 001 justinfan1 :Welcome')).toBeUndefined();
    expect(parseLine('')).toBeUndefined();
  });
});
