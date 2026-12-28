import { useEffect, useId, useLayoutEffect, useMemo, useReducer, useRef } from 'react';
import { distanceFrom, flicksToSeconds } from '@framecut/core';
import type { Asset, MediaClip } from '@framecut/core';
import { useEditor, useSession } from '../session/session-context';
import { timeToX, TRACK_HEIGHT } from './geometry';
import { toFlicks, toPixels } from './scale';
import { filmstripTiles } from './filmstrip-tiles';
import { useTimelineView } from './timeline-view';

/** Alto del clip: la pista menos su margen. */
const HEIGHT = TRACK_HEIGHT - 8;

/** Fotogramas del tramo usado, encima de la miniatura. Solo se leen y dibujan los visibles. */
export function Filmstrip({
  clip,
  asset,
}: {
  clip: MediaClip;
  asset: Extract<Asset, { kind: 'video' }>;
}) {
  const { filmstrip } = useSession();
  const owner = useId();
  const zoom = useEditor((state) => state.zoom);
  const { visible } = useTimelineView();
  const ref = useRef<HTMLCanvasElement>(null);
  const [version, refresh] = useReducer((count: number) => count + 1, 0);

  const clipLeft = timeToX(clip.start, zoom);
  const from = Math.max(0, Math.floor(visible.from - clipLeft));
  const to = Math.min(Math.ceil(toPixels(clip.duration, zoom)), Math.ceil(visible.to - clipLeft));
  const width = Math.max(0, to - from);
  const tileWidth = Math.max(16, Math.round((HEIGHT * asset.width) / asset.height));
  const { assetId, sourceIn, sourceOut, duration, speed, ramp } = clip;
  const tiles = useMemo(
    () =>
      filmstripTiles({
        from,
        to,
        tileWidth,
        // Con curva, el ritmo medio: solo decide cada cuánto se lee un fotograma.
        secondsPerPixel: (ramp ? (sourceOut - sourceIn) / duration : speed) / zoom,
        sourceIn: flicksToSeconds(sourceIn),
        ...(ramp && {
          sourceAt: (x: number) =>
            flicksToSeconds(sourceIn + distanceFrom({ speed, ramp }, sourceIn, toFlicks(x, zoom))),
        }),
      }),
    [from, to, tileWidth, speed, ramp, zoom, sourceIn, sourceOut, duration],
  );

  useEffect(() => filmstrip.subscribe(refresh), [filmstrip]);
  useEffect(() => {
    filmstrip.want(
      owner,
      assetId,
      tiles.map((tile) => tile.seconds),
    );
  }, [filmstrip, owner, assetId, tiles]);
  useEffect(() => () => filmstrip.release(owner), [filmstrip, owner]);

  useLayoutEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(HEIGHT * ratio);
    context.scale(ratio, ratio);
    let drawn = 0;
    for (const { x, seconds } of tiles) {
      const frame = filmstrip.get(assetId, seconds);
      if (!frame) continue;
      context.drawImage(frame, x - from, 0, tileWidth, HEIGHT);
      drawn++;
    }
    canvas.dataset.frames = String(drawn);
  }, [filmstrip, assetId, tiles, tileWidth, from, width, version]);

  if (width === 0) return null;
  return (
    <canvas
      ref={ref}
      data-filmstrip
      aria-hidden="true"
      className="pointer-events-none absolute top-0"
      style={{ left: from, width, height: HEIGHT }}
    />
  );
}
