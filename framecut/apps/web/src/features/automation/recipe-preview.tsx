import type { ReactNode } from 'react';
import { cx } from '@/ui/cx';
import type { PresetId } from './recipe';
import { SAMPLE_FRAMES } from './use-frames';
import type { Frames } from './use-frames';

function Phone({
  image,
  className,
  children,
}: {
  image: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div
      className={cx(
        'relative aspect-[9/16] h-full shrink-0 overflow-hidden rounded-lg bg-well bg-cover bg-center',
        className,
      )}
      style={{ backgroundImage: `url("${image}")` }}
    >
      {children}
    </div>
  );
}

interface RecipePreviewProps {
  preset: PresetId;
  words: string;
  frames?: Frames;
}

/** Qué hace cada estilo, enseñado con el vídeo de quien lo elige. */
export function RecipePreview({ preset, words, frames = SAMPLE_FRAMES }: RecipePreviewProps) {
  const [first = '', second = ''] = words.split(' ');
  const [one, two, three] = frames;
  const caption = (
    <span className="absolute inset-x-0 bottom-[14%] flex justify-center">
      <span className="rounded bg-well/85 px-2 py-0.5 text-sm font-bold text-ink [font-stretch:85%]">
        {first} <span className="text-edge">{second}</span>
      </span>
    </span>
  );
  return (
    <div
      aria-hidden="true"
      className="flex h-40 w-full items-center justify-center overflow-hidden sm:h-48"
    >
      {preset === 'talk' && <Phone image={one}>{caption}</Phone>}
      {preset === 'clips' && (
        <>
          <Phone image={two} className="-mr-16 scale-[0.8] opacity-60" />
          <Phone image={one} className="z-10 outline-4 outline-panel">
            {caption}
          </Phone>
          <Phone image={three} className="-ml-16 scale-[0.8] opacity-60" />
        </>
      )}
      {preset === 'podcast' && (
        <Phone image={one}>
          <span
            className="absolute inset-x-0 bottom-0 h-1/2 bg-cover bg-center"
            style={{ backgroundImage: `url("${two}")` }}
          />
          <span className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center">
            <span className="rounded bg-edge px-2 py-0.5 text-sm font-bold text-on-edge">
              {second}
            </span>
          </span>
        </Phone>
      )}
      {preset === 'gaming' && (
        <Phone image={one}>
          <span
            className="absolute inset-x-0 top-0 h-[36%] bg-cover bg-center"
            style={{ backgroundImage: `url("${two}")` }}
          />
          <span className="absolute inset-x-0 top-[36%] flex -translate-y-1/2 justify-center">
            <span className="px-2 text-base font-bold text-ink uppercase [text-shadow:0_0_4px_#000]">
              {first} <span className="text-track-audio">{second}</span>
            </span>
          </span>
        </Phone>
      )}
      {preset === 'music' && (
        <Phone image={one}>
          {/* Tres planos en uno: aquí se corta al ritmo. */}
          <span
            className="absolute inset-0 bg-cover bg-center [clip-path:polygon(0_40%,100%_26%,100%_64%,0_78%)]"
            style={{ backgroundImage: `url("${two}")` }}
          />
          <span
            className="absolute inset-0 bg-cover bg-center [clip-path:polygon(0_78%,100%_64%,100%_100%,0_100%)]"
            style={{ backgroundImage: `url("${three}")` }}
          />
          <span className="absolute inset-x-0 top-1/2 flex h-12 -translate-y-1/2 items-center justify-center gap-1">
            {[35, 80, 55, 100, 45, 90, 30].map((height, index) => (
              <span key={index} className="w-1 bg-ink" style={{ height: `${height}%` }} />
            ))}
          </span>
        </Phone>
      )}
      {preset === 'resize' && (
        <Phone image={one}>
          <span className="absolute inset-0 bg-well/40 backdrop-blur-md" />
          <span
            className="absolute inset-x-0 top-1/2 aspect-video -translate-y-1/2 bg-cover bg-center"
            style={{ backgroundImage: `url("${one}")` }}
          />
        </Phone>
      )}
    </div>
  );
}
