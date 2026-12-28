import type { ChannelOverview, VideoChanges, VideoComment } from '@framecut/cloud';
import { callSocial } from '@/features/automation/social-client';

const send = (method: 'PATCH' | 'POST', body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
const videoPath = (accountId: string, videoId: string) =>
  `/${accountId}/videos/${encodeURIComponent(videoId)}`;

export const readChannel = (accountId: string) =>
  callSocial<ChannelOverview>(`/${accountId}/canal`);

export const saveVideo = (accountId: string, videoId: string, changes: VideoChanges) =>
  callSocial(videoPath(accountId, videoId), send('PATCH', changes));

export const readComments = async (accountId: string, videoId: string) =>
  (await callSocial<{ comments: VideoComment[] }>(`${videoPath(accountId, videoId)}/comentarios`))
    .comments;

export const sendReply = (accountId: string, videoId: string, commentId: string, text: string) =>
  callSocial(`${videoPath(accountId, videoId)}/comentarios`, send('POST', { commentId, text }));
