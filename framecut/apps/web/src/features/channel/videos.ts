import type { ChannelVideo, VideoChanges } from '@framecut/cloud';

/** Hasta su hora, un vídeo programado es privado. */
export const isScheduled = ({ privacy, publishAt }: ChannelVideo) =>
  privacy === 'private' && publishAt !== undefined;

/** Los programados, del que sale antes al que sale después, y el resto como vienen. */
export function groupVideos(videos: readonly ChannelVideo[]) {
  const time = ({ publishAt }: ChannelVideo) => Date.parse(publishAt ?? '');
  return {
    scheduled: videos.filter(isScheduled).toSorted((a, b) => time(a) - time(b)),
    latest: videos.filter((video) => !isScheduled(video)),
  };
}

/** Con menos vídeos, compararlos no dice nada. */
const ENOUGH = 4;

/** El vídeo público que destaca entre los últimos, o `undefined` si no hay ninguno claro. */
export function standout(videos: readonly ChannelVideo[]) {
  const ranked = videos
    .filter(({ privacy }) => privacy === 'public')
    .toSorted((a, b) => b.views - a.views);
  const [best, second] = ranked;
  if (!best || !second || ranked.length < ENOUGH || best.views === second.views) return undefined;
  const views = (index: number) => ranked[index]?.views ?? 0;
  const half = ranked.length / 2;
  const median = Math.floor((views(Math.ceil(half) - 1) + views(Math.floor(half))) / 2);
  return { video: best, count: ranked.length, median };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Los que van mejor de lo normal en este canal, contando los días que llevan: uno viejo tiene más visitas solo por
 * haber estado más tiempo. Los de menos de dos días aún no dicen nada.
 */
export function worthRepeating(videos: readonly ChannelVideo[], now: Date): ChannelVideo[] {
  const rated = videos
    .filter(({ privacy }) => privacy === 'public')
    .map((video) => {
      const days = (now.getTime() - Date.parse(video.publishedAt)) / DAY_MS;
      return { video, days, pace: video.views / Math.max(1, days) };
    })
    .filter(({ days }) => days >= 2)
    .toSorted((a, b) => b.pace - a.pace);
  if (rated.length < ENOUGH) return [];
  const usual = rated[Math.floor(rated.length / 2)]?.pace ?? 0;
  return rated
    .filter(({ pace }) => pace > 0 && pace >= usual * 1.5)
    .slice(0, 3)
    .map(({ video }) => video);
}

/** Lo que se va a guardar de verdad: YouTube no admite los signos `<` y `>`. */
export const cleanChanges = ({ title, description, privacy }: VideoChanges): VideoChanges => ({
  title: title.replaceAll(/[<>]/g, '').trim(),
  description: description.replaceAll(/[<>]/g, ''),
  privacy,
});

/** El vídeo tal como queda al guardarlo. Si deja de ser privado, deja de estar programado. */
export function applyChanges(
  { publishAt, ...video }: ChannelVideo,
  changes: VideoChanges,
): ChannelVideo {
  const kept = publishAt !== undefined && changes.privacy === 'private';
  return { ...video, ...changes, ...(kept && { publishAt }) };
}
