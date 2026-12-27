import { z } from 'zod';
import type { Privacy } from './network';

export interface ChannelVideo {
  id: string;
  title: string;
  description: string;
  thumbnail?: string;
  privacy: Privacy;
  /** Cuándo saldrá, si está programado. */
  publishAt?: string;
  publishedAt: string;
  views: number;
  likes: number;
  comments: number;
}

export interface ChannelOverview {
  name: string;
  /** Falta si el canal lo oculta. */
  subscribers?: number;
  views: number;
  /** Los últimos, del más nuevo al más antiguo. */
  videos: ChannelVideo[];
}

export interface VideoComment {
  id: string;
  author: string;
  text: string;
  publishedAt: string;
  likes: number;
  replies: { id: string; author: string; text: string }[];
}

export const videoIdSchema = z.string().regex(/^[\w-]{5,20}$/);
export const videoChangesSchema = z.strictObject({
  title: z.string().trim().min(1).max(100),
  description: z.string().max(5000),
  privacy: z.enum(['public', 'unlisted', 'private']),
});
export type VideoChanges = z.infer<typeof videoChangesSchema>;
export const replySchema = z.strictObject({
  commentId: z.string().regex(/^[\w.-]{5,100}$/),
  text: z.string().trim().min(1).max(2000),
});

/** Llevar un canal sin salir de la aplicación. No todas las redes lo permiten. */
export interface ChannelManager {
  overview: (accessToken: string) => Promise<ChannelOverview>;
  update: (accessToken: string, videoId: string, changes: VideoChanges) => Promise<void>;
  comments: (accessToken: string, videoId: string) => Promise<VideoComment[]>;
  reply: (accessToken: string, commentId: string, text: string) => Promise<void>;
}
