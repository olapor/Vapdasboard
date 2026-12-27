import type { PresetId } from './recipe';

/** Una persona hablando, en formas. `x` la desplaza dentro del cuadro. */
function Person({ scale = 1 }: { scale?: number }) {
  return (
    <g transform={`translate(45 84) scale(${scale})`}>
      <circle cy="-16" r="13" className="fill-ink/85" />
      <path d="M-27 76V36C-27 14-16 2 0 2s27 12 27 34v40z" className="fill-ink/85" />
    </g>
  );
}

function Phone({ x = 0, children }: { x?: number; children: React.ReactNode }) {
  return (
    <svg
      x={x}
      width="90"
      height="160"
      viewBox="0 0 90 160"
      className="overflow-hidden"
      style={{ clipPath: 'inset(0 round 12px)' }}
    >
      {children}
    </svg>
  );
}

/** Cómo queda un vídeo con cada receta. Es un dibujo: no pretende ser un vídeo de nadie. */
export function RecipePreview({ preset, words }: { preset: PresetId; words: string }) {
  const [first = '', second = ''] = words.split(' ');
  const caption = (
    <g textAnchor="middle" className="text-[13px] font-bold [font-stretch:80%]">
      <rect x="10" y="121" width="70" height="19" rx="4" className="fill-well/80" />
      <text x="45" y="135">
        <tspan className="fill-ink">{first} </tspan>
        <tspan className="fill-edge">{second}</tspan>
      </text>
    </g>
  );
  return (
    <svg
      viewBox={preset === 'clips' ? '-30 0 150 160' : '0 0 90 160'}
      aria-hidden="true"
      className="h-36 w-full sm:h-44"
    >
      {preset === 'talk' && (
        <Phone>
          <rect width="90" height="160" rx="12" className="fill-clip-video" />
          <Person scale={1.25} />
          {caption}
        </Phone>
      )}
      {preset === 'clips' &&
        [1, 2, 0].map((index) => (
          <g
            key={index}
            transform={
              ['', 'translate(-26 16) scale(.8)', 'translate(44 16) scale(.8)'][index] || undefined
            }
          >
            <Phone>
              <rect
                width="90"
                height="160"
                rx="12"
                className={index === 0 ? 'fill-clip-video' : 'fill-text-clip'}
              />
              <Person />
              {index === 0 && caption}
            </Phone>
          </g>
        ))}
      {preset === 'music' && (
        <Phone>
          <rect width="90" height="160" rx="12" className="fill-clip-audio" />
          {[22, 46, 70, 38, 58, 30, 50].map((height, index) => (
            <rect
              key={index}
              x={11 + index * 10}
              y={80 - height / 2}
              width="6"
              height={height}
              rx="3"
              className="fill-track-audio"
            />
          ))}
        </Phone>
      )}
      {preset === 'resize' && (
        <Phone>
          <rect width="90" height="160" rx="12" className="fill-text-clip" />
          <g opacity=".35" transform="translate(-22 -28) scale(1.5)">
            <Person />
          </g>
          <svg y="55" width="90" height="50" viewBox="0 0 90 50">
            <rect width="90" height="50" className="fill-clip-video" />
            <g transform="translate(22 -16) scale(.5)">
              <Person />
            </g>
          </svg>
        </Phone>
      )}
    </svg>
  );
}
