import { grabFrame } from '@framecut/engine';

export interface FreezeRequest {
  file: Blob;
  seconds: number;
}

/** `null` si el fotograma no se puede leer. */
export type FreezeResponse = Blob | null;

self.onmessage = async ({ data }: MessageEvent<FreezeRequest>) => {
  const respond = (response: FreezeResponse) => self.postMessage(response);
  try {
    respond(await grabFrame(data.file, data.seconds));
  } catch (error) {
    console.error(error);
    respond(null);
  }
};
