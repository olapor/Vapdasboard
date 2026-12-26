import {
  clipContains,
  clipEnd,
  findClip,
  flicksToSeconds,
  secondsToFlicks,
  snapToFrame,
  sourceTime,
  valueAt,
} from '@framecut/core';
import type { Asset, MediaClip } from '@framecut/core';
import type { EditorSession } from '../session/editor-session';
import { createId, selectedClipIds } from './actions';
import type { FreezeRequest, FreezeResponse } from './freeze.worker';

const FREEZE_SECONDS = 2;

/** El vídeo bajo el cabezal: el seleccionado o, si no hay ninguno, el de la pista más alta. */
export function freezableClip(session: EditorSession): MediaClip | undefined {
  const { edit, playhead } = session.store.getState();
  const { tracks, assets } = edit.document;
  const selected = selectedClipIds(session);
  const crossing = tracks
    .filter((track) => track.kind === 'video' && !track.locked)
    .toReversed()
    .flatMap((track) => track.clips)
    .filter(
      (clip): clip is MediaClip =>
        clip.kind === 'media' &&
        assets[clip.assetId]?.kind === 'video' &&
        clipContains(clip, playhead),
    );
  return crossing.find((clip) => selected.includes(clip.id)) ?? crossing[0];
}

/** Detiene la imagen dos segundos en el cabezal: lo demás de la pista espera. */
export async function freezeFrame(session: EditorSession): Promise<boolean> {
  const clip = freezableClip(session);
  if (!clip) return false;
  const { playhead, edit } = session.store.getState();
  const name = edit.document.assets[clip.assetId]?.name ?? '';
  const file = await session.media.file(clip.assetId);
  if (!file) return false;
  const still = await grab({ file, seconds: flicksToSeconds(sourceTime(clip, playhead)) });
  if (!still) return false;
  const asset = await new Promise<Asset>((resolve) => {
    const image = new File([still], `${name.replace(/\.[^.]+$/, '')}.png`, { type: 'image/png' });
    session.importer.add([image], resolve);
  });
  insertStill(session, clip.id, asset, playhead);
  return true;
}

function insertStill(session: EditorSession, clipId: string, asset: Asset, time: number): void {
  const { document } = session.store.getState().edit;
  // Mientras se leía el fotograma, el clip puede haber cambiado.
  const found = findClip(document, clipId);
  if (found?.clip.kind !== 'media' || !clipContains(found.clip, time)) return;
  const { clip, track } = found;
  const mergeKey = `freeze-${asset.id}`;
  if (clip.start < time && clipEnd(clip) > time) {
    const splits = [{ clipId, newId: createId() }];
    session.execute({ type: 'clips.split', payload: { time, splits } }, { mergeKey });
  }
  const duration = snapToFrame(secondsToFlicks(FREEZE_SECONDS), document.settings.frameRate);
  const at = (property: 'x' | 'y' | 'scale' | 'rotation' | 'opacity') =>
    valueAt(clip, property, time);
  const still: MediaClip = {
    ...clip,
    id: createId(),
    assetId: asset.id,
    start: time,
    duration,
    sourceIn: 0,
    sourceOut: duration,
    speed: 1,
    transform: {
      x: at('x'),
      y: at('y'),
      scale: at('scale'),
      rotation: at('rotation'),
      opacity: at('opacity'),
    },
    audio: { volume: 1, fadeIn: 0, fadeOut: 0 },
    keyframes: {},
  };
  session.execute(
    { type: 'clips.insertRipple', payload: { trackId: track.id, clip: still } },
    { mergeKey },
  );
  session.closeGesture();
  session.select({ kind: 'clips', ids: [still.id] });
}

function grab(request: FreezeRequest): Promise<FreezeResponse> {
  return new Promise((resolve) => {
    const worker = new Worker(new URL('./freeze.worker.ts', import.meta.url), { type: 'module' });
    const finish = (response: FreezeResponse) => {
      worker.terminate();
      resolve(response);
    };
    worker.onmessage = ({ data }: MessageEvent<FreezeResponse>) => finish(data);
    worker.onerror = () => finish(null);
    worker.postMessage(request);
  });
}
