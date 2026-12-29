import { useEffect, useRef } from 'react';
import { CAPTION_STYLES, captionLook } from '@framecut/core';
import type { CaptionStyle } from '@framecut/core';
import { cssFont, rasterizeText } from '@framecut/engine';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';
import { Dialog } from '@/ui/dialog';
import { useSession } from '../session/session-context';

const PREVIEW = { width: 320, height: 180 };
/** En la miniatura, la letra se ve más grande que en el vídeo. */
const PREVIEW_SCALE = 3.4;

interface CaptionStylesDialogProps {
  open: boolean;
  onClose: () => void;
  trackId: string | undefined;
}

/** Plantillas de subtítulo. Se aplican a toda la pista. */
export function CaptionStylesDialog({ open, onClose, trackId }: CaptionStylesDialogProps) {
  const { styles } = useMessages().captions;
  const session = useSession();
  return (
    <Dialog open={open} onOpenChange={onClose} title={styles.title}>
      <p className="mb-4 text-muted">{styles.hint}</p>
      <CaptionStyleGrid
        onPick={(style) => {
          if (trackId !== undefined) {
            session.execute({ type: 'captions.applyStyle', payload: { trackId, style } });
          }
          onClose();
        }}
      />
    </Dialog>
  );
}

/** Todos los estilos, dibujados como saldrán en el vídeo. */
export function CaptionStyleGrid({ onPick }: { onPick: (style: CaptionStyle) => void }) {
  const { styles } = useMessages().captions;
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {CAPTION_STYLES.map((style) => (
        <li key={style}>
          <button
            type="button"
            className="group block w-full text-left"
            onClick={() => onPick(style)}
          >
            <StylePreview style={style} />
            <span className="mt-1 block text-xs">{styles.names[style]}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Dibujada con el mismo código que el vídeo, con la segunda palabra sonando. */
export function StylePreview({ style, className }: { style: CaptionStyle; className?: string }) {
  const { styles } = useMessages().captions;
  // Este resalta las cifras: sin una en la muestra, no se vería lo que hace.
  const marks = captionLook(style).highlight?.type === 'keywords';
  const sample = marks ? styles.keySample : styles.sample;
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let current = true;
    const { text, highlight } = captionLook(style);
    const shown = { ...text, content: sample, size: text.size * PREVIEW_SCALE };
    const draw = () => {
      const context = ref.current?.getContext('2d');
      if (!current || !context) return;
      context.clearRect(0, 0, PREVIEW.width, PREVIEW.height);
      const active = highlight ? { ...highlight, word: 1 } : undefined;
      context.drawImage(rasterizeText(shown, PREVIEW, 1, active), 0, 0);
    };
    // Si la letra no llega, se enseña con la del sistema.
    document.fonts.load(cssFont(shown, 16), sample).then(draw, draw);
    return () => {
      current = false;
    };
  }, [style, sample]);
  return (
    <canvas
      ref={ref}
      {...PREVIEW}
      aria-hidden="true"
      className={cx(
        'block aspect-video w-full rounded-ctl bg-linear-to-br from-control to-raised outline-offset-1 group-hover:outline-2 group-hover:outline-edge',
        className,
      )}
    />
  );
}
