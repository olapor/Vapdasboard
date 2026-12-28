import { useEffect, useRef } from 'react';
import { createTextClip, TEXT_PRESET_NAMES } from '@framecut/core';
import type { TextPreset, TextStyle } from '@framecut/core';
import { cssFont, rasterizeText } from '@framecut/engine';
import { useMessages } from '@/i18n';
import { LibraryTile, TILE_GRID } from '../library/library-tile';
import { useSession } from '../session/session-context';
import { addText } from '../timeline/actions';

const PREVIEW = { width: 320, height: 180 };
/** En la miniatura, la letra se ve más grande que en el vídeo: si no, muchas no se leerían. */
const PREVIEW_SIZE = { min: 0.17, max: 0.26 };

/** Estilos y plantillas de título, dibujados con el mismo código que el vídeo. */
export function TitleGallery() {
  const t = useMessages();
  const session = useSession();
  return (
    <ul aria-label={t.library.titles.text} className={TILE_GRID}>
      {TEXT_PRESET_NAMES.map((preset) => {
        const name = t.text.presets[preset];
        return (
          <LibraryTile
            key={preset}
            name={name}
            onPick={() => addText(session, preset, name)}
            onDropAt={({ time }) => addText(session, preset, name, time)}
          >
            <TitlePreview preset={preset} content={name} />
          </LibraryTile>
        );
      })}
    </ul>
  );
}

function previewStyle(preset: TextPreset, content: string): TextStyle {
  const { text } = createTextClip({ id: preset, start: 0, duration: 1, preset, content });
  const size = Math.min(PREVIEW_SIZE.max, Math.max(PREVIEW_SIZE.min, text.size));
  return { ...text, size };
}

function TitlePreview({ preset, content }: { preset: TextPreset; content: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let current = true;
    const style = previewStyle(preset, content);
    const draw = () => {
      const context = ref.current?.getContext('2d');
      if (!current || !context) return;
      context.clearRect(0, 0, PREVIEW.width, PREVIEW.height);
      context.drawImage(rasterizeText(style, PREVIEW), 0, 0);
    };
    // Si la letra no llega, se enseña con la del sistema.
    document.fonts.load(cssFont(style, 16), content).then(draw, draw);
    return () => {
      current = false;
    };
  }, [preset, content]);
  return (
    <canvas
      ref={ref}
      {...PREVIEW}
      aria-hidden="true"
      className="block size-full bg-linear-to-br from-control to-raised"
    />
  );
}
