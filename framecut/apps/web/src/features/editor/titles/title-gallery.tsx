import { useEffect, useRef, useState } from 'react';
import { LayoutTemplate } from 'lucide-react';
import { createTextClip, TEXT_PRESET_NAMES } from '@framecut/core';
import type { TextPreset, TextStyle } from '@framecut/core';
import { cssFont, rasterizeText } from '@framecut/engine';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Dialog } from '@/ui/dialog';
import { useSession } from '../session/session-context';
import { addText } from '../timeline/actions';

const PREVIEW = { width: 320, height: 180 };
/** En la miniatura, la letra se ve más grande que en el vídeo: si no, muchas no se leerían. */
const PREVIEW_SIZE = { min: 0.17, max: 0.26 };

/** Plantillas de título, dibujadas con el mismo código que el vídeo. */
export function TitleGallery() {
  const t = useMessages();
  const session = useSession();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <LayoutTemplate className="size-4" aria-hidden="true" /> {t.text.templates}
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title={t.text.templatesTitle}>
        <p className="mb-4 text-muted">{t.text.templatesHint}</p>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {TEXT_PRESET_NAMES.map((preset) => (
            <li key={preset}>
              <button
                type="button"
                className="group block w-full text-left"
                onClick={() => {
                  addText(session, preset, t.text.presets[preset]);
                  setOpen(false);
                }}
              >
                <TitlePreview preset={preset} content={t.text.presets[preset]} />
                <span className="mt-1 block text-xs">{t.text.presets[preset]}</span>
              </button>
            </li>
          ))}
        </ul>
      </Dialog>
    </>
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
      className="block aspect-video w-full rounded-ctl bg-linear-to-br from-control to-raised outline-offset-1 group-hover:outline-2 group-hover:outline-edge"
    />
  );
}
