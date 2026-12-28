import { useEffect, useRef } from 'react';
import { useMessages } from '@/i18n';
import type { Capture } from './capture';

/** En decibelios, como oye el oído: hablando normal, la barra ronda los dos tercios. */
const FLOOR = -60;
export const levelFraction = (level: number) =>
  Math.min(1, Math.max(0, 1 - (20 * Math.log10(Math.max(level, 1e-6))) / FLOOR));

/** Lo que tarda en caer del todo: así un golpe corto llega a verse. */
const FALL_SECONDS = 1;

export function LevelMeter({ capture }: { capture: Capture }) {
  const t = useMessages();
  const meter = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);

  // Sin pasar por React: se actualiza en cada refresco de pantalla.
  useEffect(() => {
    let frame = 0;
    let shown = 0;
    let last = performance.now();
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      shown = Math.max(levelFraction(capture.level()), shown - (now - last) / 1000 / FALL_SECONDS);
      last = now;
      if (bar.current) bar.current.style.transform = `scaleX(${shown})`;
      meter.current?.setAttribute('aria-valuenow', String(Math.round(shown * 100)));
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [capture]);

  return (
    <div>
      <p className="mb-1.5 text-muted">{t.record.level}</p>
      <div
        ref={meter}
        role="meter"
        aria-label={t.record.level}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={0}
        className="h-2.5 overflow-hidden rounded-full bg-well"
      >
        <div
          ref={bar}
          className="h-full origin-left bg-linear-to-r from-track-audio from-75% to-danger"
          style={{ transform: 'scaleX(0)' }}
        />
      </div>
    </div>
  );
}
