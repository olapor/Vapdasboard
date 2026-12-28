import { clipEnd, frameDuration, keyframeTimes } from '@framecut/core';
import type { MediaClip } from '@framecut/core';
import type { EditorSession } from '../session/editor-session';
import { createId } from '../timeline/actions';

export type SlowZoom = 'closer' | 'further';

/** Cuánto se amplía de principio a fin: se nota, pero no pierde nitidez. */
const AMOUNT = 1.2;

/** Hacia dónde va el zoom de un clip. Lo que se haya animado a mano con más puntos no cuenta. */
export function slowZoomOf({ keyframes }: MediaClip): SlowZoom | null {
  const [first, last, ...rest] = keyframes.scale ?? [];
  if (!first || !last || rest.length > 0 || first.value === last.value) return null;
  return last.value > first.value ? 'closer' : 'further';
}

/** Acerca o aleja la imagen despacio durante todo el clip, o la deja quieta. */
export function setSlowZoom(session: EditorSession, clip: MediaClip, zoom: SlowZoom | null): void {
  const { settings } = session.store.getState().edit.document;
  const frame = frameDuration(settings.frameRate);
  const clipId = clip.id;
  const options = { mergeKey: `slow-zoom-${createId()}` };
  const values = clip.keyframes.scale?.map(({ value }) => value) ?? [clip.transform.scale];
  const base = Math.min(...values);
  for (const time of keyframeTimes(clip, frame, ['scale'])) {
    session.execute(
      { type: 'keyframes.remove', payload: { clipId, property: 'scale', time } },
      options,
    );
  }
  const set = (time: number, scale: number) =>
    session.execute(
      { type: 'clips.setProperties', payload: { clipId, time, values: { scale } } },
      options,
    );
  set(clip.start, base);
  if (zoom) {
    const sides = [
      { time: clip.start, scale: zoom === 'closer' ? base : base * AMOUNT },
      { time: clipEnd(clip) - frame, scale: zoom === 'closer' ? base * AMOUNT : base },
    ];
    for (const { time, scale } of sides) {
      session.execute(
        { type: 'keyframes.add', payload: { clipId, property: 'scale', time } },
        options,
      );
      set(time, scale);
    }
  }
  session.closeGesture();
}
