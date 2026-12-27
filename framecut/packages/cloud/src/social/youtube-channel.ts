import { z } from 'zod';
import type { ChannelManager } from './channel';
import { socialError } from './request';

/** Petición a la API de datos ya autorizada: devuelve el cuerpo o lanza el motivo. */
export type CallYouTube = (
  accessToken: string,
  path: string,
  change?: { method: 'POST' | 'PUT'; body: unknown },
) => Promise<unknown>;

const count = z.coerce.number().catch(0);
const privacy = z.enum(['public', 'unlisted', 'private']);
const VIDEOS = 25;

const channelSchema = z.object({
  items: z
    .array(
      z.object({
        snippet: z.object({ title: z.string() }),
        statistics: z.object({
          subscriberCount: count.optional(),
          hiddenSubscriberCount: z.boolean().default(false),
          viewCount: count,
        }),
        contentDetails: z.object({ relatedPlaylists: z.object({ uploads: z.string() }) }),
      }),
    )
    .default([]),
});
const playlistSchema = z.object({
  items: z.array(z.object({ contentDetails: z.object({ videoId: z.string() }) })).default([]),
});
const videosSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string(),
        snippet: z.object({
          title: z.string(),
          description: z.string(),
          publishedAt: z.string(),
          thumbnails: z.object({ medium: z.object({ url: z.url() }).optional() }).optional(),
        }),
        status: z.object({ privacyStatus: privacy, publishAt: z.string().optional() }),
        statistics: z
          .object({ viewCount: count, likeCount: count, commentCount: count })
          .partial()
          .default({}),
      }),
    )
    .default([]),
});
/** Al cambiar un vídeo, lo que no se mande se borra: por eso se conserva todo lo que ya tenía. */
const editableSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      snippet: z.looseObject({
        categoryId: z.string(),
        tags: z.array(z.string()).optional(),
        defaultLanguage: z.string().optional(),
        defaultAudioLanguage: z.string().optional(),
      }),
      status: z.object({
        privacyStatus: privacy,
        publishAt: z.string().optional(),
        license: z.string().optional(),
        embeddable: z.boolean().optional(),
        publicStatsViewable: z.boolean().optional(),
        selfDeclaredMadeForKids: z.boolean().optional(),
      }),
    }),
  ),
});
const commentSnippet = z.object({
  authorDisplayName: z.string(),
  textOriginal: z.string().optional(),
  textDisplay: z.string(),
  publishedAt: z.string(),
  likeCount: count,
});
const commentsSchema = z.object({
  items: z
    .array(
      z.object({
        snippet: z.object({
          topLevelComment: z.object({ id: z.string(), snippet: commentSnippet }),
        }),
        replies: z
          .object({ comments: z.array(z.object({ id: z.string(), snippet: commentSnippet })) })
          .optional(),
      }),
    )
    .default([]),
});

export function createYouTubeChannel(call: CallYouTube): ChannelManager {
  return {
    async overview(accessToken) {
      const { items } = channelSchema.parse(
        await call(
          accessToken,
          '/youtube/v3/channels?part=snippet,statistics,contentDetails&mine=true',
        ),
      );
      const [channel] = items;
      if (!channel) throw socialError('social_reconnect', 409);
      const { snippet, statistics, contentDetails } = channel;
      const { uploads } = contentDetails.relatedPlaylists;
      const list = playlistSchema.parse(
        await call(
          accessToken,
          `/youtube/v3/playlistItems?part=contentDetails&maxResults=${VIDEOS}&playlistId=${encodeURIComponent(uploads)}`,
        ),
      );
      const ids = list.items.map((item) => item.contentDetails.videoId);
      const videos =
        ids.length === 0
          ? []
          : videosSchema.parse(
              await call(
                accessToken,
                `/youtube/v3/videos?part=snippet,status,statistics&id=${encodeURIComponent(ids.join(','))}`,
              ),
            ).items;
      return {
        name: snippet.title,
        ...(statistics.subscriberCount !== undefined &&
          !statistics.hiddenSubscriberCount && { subscribers: statistics.subscriberCount }),
        views: statistics.viewCount,
        videos: videos.map((video) => {
          const thumbnail = video.snippet.thumbnails?.medium?.url;
          return {
            id: video.id,
            title: video.snippet.title,
            description: video.snippet.description,
            ...(thumbnail && { thumbnail }),
            privacy: video.status.privacyStatus,
            ...(video.status.publishAt && { publishAt: video.status.publishAt }),
            publishedAt: video.snippet.publishedAt,
            views: video.statistics.viewCount ?? 0,
            likes: video.statistics.likeCount ?? 0,
            comments: video.statistics.commentCount ?? 0,
          };
        }),
      };
    },
    async update(accessToken, videoId, changes) {
      const path = `/youtube/v3/videos?part=snippet,status&id=${encodeURIComponent(videoId)}`;
      const [video] = editableSchema.parse(await call(accessToken, path)).items;
      if (!video) throw socialError('social_rejected', 404);
      const { categoryId, tags, defaultLanguage, defaultAudioLanguage } = video.snippet;
      const { publishAt, ...status } = video.status;
      // Un vídeo programado es privado hasta su hora: si se le cambia la privacidad, deja de estarlo.
      const scheduled = publishAt !== undefined && changes.privacy === 'private';
      await call(accessToken, '/youtube/v3/videos?part=snippet,status', {
        method: 'PUT',
        body: {
          id: videoId,
          snippet: {
            ...{ categoryId, tags, defaultLanguage, defaultAudioLanguage },
            title: changes.title.replaceAll(/[<>]/g, ''),
            description: changes.description.replaceAll(/[<>]/g, ''),
          },
          status: { ...status, privacyStatus: changes.privacy, ...(scheduled && { publishAt }) },
        },
      });
    },
    async comments(accessToken, videoId) {
      const { items } = commentsSchema.parse(
        await call(
          accessToken,
          `/youtube/v3/commentThreads?part=snippet,replies&order=time&maxResults=30&videoId=${encodeURIComponent(videoId)}`,
        ),
      );
      const text = (snippet: z.infer<typeof commentSnippet>) =>
        snippet.textOriginal ?? snippet.textDisplay;
      return items.map(({ snippet: { topLevelComment }, replies }) => ({
        id: topLevelComment.id,
        author: topLevelComment.snippet.authorDisplayName,
        text: text(topLevelComment.snippet),
        publishedAt: topLevelComment.snippet.publishedAt,
        likes: topLevelComment.snippet.likeCount,
        replies: (replies?.comments ?? []).map(({ id, snippet }) => ({
          ...{ id, author: snippet.authorDisplayName, text: text(snippet) },
        })),
      }));
    },
    async reply(accessToken, commentId, text) {
      await call(accessToken, '/youtube/v3/comments?part=snippet', {
        method: 'POST',
        body: { snippet: { parentId: commentId, textOriginal: text } },
      });
    },
  };
}
