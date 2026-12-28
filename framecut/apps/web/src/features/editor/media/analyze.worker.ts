import { analyzeMedia, MediaError } from '@framecut/engine';
import type { MediaAnalysis, MediaErrorCode } from '@framecut/engine';

export type AnalyzeResponse =
  | { type: 'progress'; fraction: number }
  | { type: 'done'; analysis: MediaAnalysis }
  | { type: 'failed'; code: MediaErrorCode; detail: string };

const post = (response: AnalyzeResponse) => self.postMessage(response);

self.onmessage = async (event: MessageEvent<File>) => {
  try {
    const analysis = await analyzeMedia(event.data, (fraction) =>
      post({ type: 'progress', fraction }),
    );
    post({ type: 'done', analysis });
  } catch (error) {
    const known = error instanceof MediaError ? error : new MediaError('damaged');
    post({ type: 'failed', code: known.code, detail: known.detail });
  }
};
