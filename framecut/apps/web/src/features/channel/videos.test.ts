import type { ChannelVideo } from '@framecut/cloud';
import { describe, expect, it } from 'vitest';
import { applyChanges, cleanChanges, groupVideos, standout, worthRepeating } from './videos';

const video = (id: string, changes: Partial<ChannelVideo> = {}): ChannelVideo => ({
  ...{ id, title: id, description: '', privacy: 'public', publishedAt: '2026-12-01T10:00:00Z' },
  ...{ views: 0, likes: 0, comments: 0 },
  ...changes,
});
const viewed = (...views: number[]) =>
  views.map((count, index) => video(`v${index}`, { views: count }));

describe('groupVideos', () => {
  it('separa los programados y los ordena por su hora', () => {
    const { scheduled, latest } = groupVideos([
      video('tarde', { privacy: 'private', publishAt: '2027-01-03T10:00:00Z' }),
      video('publico'),
      video('pronto', { privacy: 'private', publishAt: '2027-01-01T10:00:00Z' }),
      video('privado', { privacy: 'private' }),
    ]);
    expect(scheduled.map(({ id }) => id)).toEqual(['pronto', 'tarde']);
    expect(latest.map(({ id }) => id)).toEqual(['publico', 'privado']);
  });
});

describe('standout', () => {
  it('compara el más visto con la mediana', () => {
    expect(standout(viewed(10, 90, 20, 31))).toMatchObject({
      ...{ video: { id: 'v1' }, count: 4, median: 25 },
    });
    expect(standout(viewed(10, 90, 20, 30, 40))).toMatchObject({ count: 5, median: 30 });
  });

  it('calla si hay pocos vídeos públicos o ninguno destaca', () => {
    expect(standout(viewed(1, 2, 3))).toBeUndefined();
    expect(standout(viewed(0, 0, 0, 0))).toBeUndefined();
    expect(standout([...viewed(1, 2, 3), video('x', { privacy: 'unlisted' })])).toBeUndefined();
  });
});

describe('al guardar', () => {
  const changes = { title: ' <b>Hola ', description: 'a > b', privacy: 'private' } as const;

  it('quita lo que YouTube no admite', () => {
    expect(cleanChanges(changes)).toEqual({
      ...{ title: 'bHola', description: 'a  b', privacy: 'private' },
    });
  });

  it('solo sigue programado si sigue siendo privado', () => {
    const planned = video('p', { privacy: 'private', publishAt: '2027-01-01T10:00:00Z' });
    expect(applyChanges(planned, changes).publishAt).toBe(planned.publishAt);
    expect(applyChanges(planned, { ...changes, privacy: 'public' })).not.toHaveProperty(
      'publishAt',
    );
  });
});

it('propone repetir los que van mejor para el tiempo que llevan', () => {
  const now = new Date('2026-12-27T12:00:00Z');
  const aged = (id: string, days: number, views: number): ChannelVideo => ({
    ...{ id, title: id, description: '', privacy: 'public', views, likes: 0, comments: 0 },
    publishedAt: new Date(now.getTime() - days * 86_400_000).toISOString(),
  });
  const list = [
    aged('viejo', 100, 1000),
    aged('normal', 10, 100),
    aged('otro', 10, 90),
    aged('bueno', 10, 400),
    aged('de hoy', 0.5, 900),
  ];
  expect(worthRepeating(list, now).map(({ id }) => id)).toEqual(['bueno']);
  expect(worthRepeating(list.slice(1), now)).toEqual([]);
});
