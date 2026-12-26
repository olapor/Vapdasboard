import { useMonitorView } from './monitor-view';

/** Márgenes de SMPTE ST 2046-1: acción en el 93 % de la imagen y títulos en el 90 %. */
const SAFE_AREAS = [
  { name: 'action', inset: '3.5%' },
  { name: 'title', inset: '5%' },
] as const;

const THIRDS = ['33.333%', '66.667%'] as const;

/** Ayudas de encuadre. Se dibujan encima de la imagen, no en ella: nunca salen en el vídeo. */
export function FramingGuides() {
  const { safeAreas, grid } = useMonitorView();
  return (
    // La mezcla las hace visibles sobre cualquier color.
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 mix-blend-difference">
      {grid &&
        THIRDS.map((position) => (
          <div key={position} data-framing="grid">
            <div className="absolute inset-y-0 w-px bg-ink/60" style={{ left: position }} />
            <div className="absolute inset-x-0 h-px bg-ink/60" style={{ top: position }} />
          </div>
        ))}
      {safeAreas &&
        SAFE_AREAS.map(({ name, inset }) => (
          <div
            key={name}
            data-framing={name}
            className="absolute border border-ink/70"
            style={{ top: inset, bottom: inset, left: inset, right: inset }}
          />
        ))}
    </div>
  );
}
