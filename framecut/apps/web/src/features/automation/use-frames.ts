import { useEffect, useState } from 'react';

/** Mientras no hay vídeo, o si no se puede leer, los de ejemplo. */
export const SAMPLE_FRAMES = [
  '/ejemplo/atardecer.jpg',
  '/ejemplo/mar.jpg',
  '/ejemplo/aurora.jpg',
] as const;
export type Frames = readonly [string, string, string];

const HEIGHT = 320;
const PATIENCE_MS = 6000;

/** Espera a que ocurra, o falla: un vídeo que el navegador no entiende puede no avisar nunca. */
const until = (video: HTMLVideoElement, event: string, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const fail = () => reject(new Error(`El vídeo no ha llegado a «${event}»`));
    const timer = setTimeout(fail, PATIENCE_MS);
    signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    video.addEventListener(event, () => (clearTimeout(timer), resolve()), { once: true, signal });
    video.addEventListener('error', () => (clearTimeout(timer), fail()), { once: true, signal });
  });

async function capture(url: string, signal: AbortSignal): Promise<Frames> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  try {
    const ready = until(video, 'loadeddata', signal);
    video.src = url;
    video.load();
    await ready;
    const canvas = document.createElement('canvas');
    canvas.height = HEIGHT;
    canvas.width = Math.round((HEIGHT * video.videoWidth) / video.videoHeight);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Sin canvas');
    const at = async (part: number) => {
      const seeked = until(video, 'seeked', signal);
      video.currentTime = video.duration * part;
      await seeked;
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.8);
    };
    return [await at(0.15), await at(0.45), await at(0.75)];
  } finally {
    video.removeAttribute('src');
    video.load();
  }
}

/** Tres momentos del vídeo elegido, para enseñar cada estilo con él. */
export function useFrames(file: File | undefined): Frames {
  const [frames, setFrames] = useState<Frames>(SAMPLE_FRAMES);
  useEffect(() => {
    if (!file) return;
    const stop = new AbortController();
    const url = URL.createObjectURL(file);
    capture(url, stop.signal)
      .then(
        (captured) => {
          if (!stop.signal.aborted) setFrames(captured);
        },
        (error: unknown) => {
          if (!stop.signal.aborted) console.warn('Sin imágenes del vídeo', error);
        },
      )
      .finally(() => URL.revokeObjectURL(url));
    return () => stop.abort();
  }, [file]);
  return frames;
}
