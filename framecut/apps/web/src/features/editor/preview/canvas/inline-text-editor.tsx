import { useEffect, useRef, useState } from 'react';
import { MAX_TEXT_LENGTH } from '@framecut/core';
import type { ProjectDocument } from '@framecut/core';
import { cssFont, TEXT_LAYOUT_HEIGHT } from '@framecut/engine';
import { useMessages } from '@/i18n';
import { useSession } from '../../session/session-context';
import { shownTime } from '../monitor-frame';
import type { CanvasLayer } from './canvas-layers';
import { measureText } from './measure-text';

interface InlineTextEditorProps {
  layer: CanvasLayer;
  document: ProjectDocument;
  view: { left: number; top: number; scale: number };
  onClose: () => void;
}

/**
 * Edita el texto en su sitio, con su letra y su tamaño. Mientras tanto, el del vídeo se oculta: si no, se
 * verían los dos. Se aplica entero al salir, y Escape lo descarta.
 */
export function InlineTextEditor({ layer, document, view, onClose }: InlineTextEditorProps) {
  const t = useMessages();
  const session = useSession();
  const { clip, box } = layer;
  const field = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState(clip.kind === 'text' ? clip.text.content : '');
  const discarded = useRef(false);

  useEffect(() => {
    const { edit, playhead } = session.store.getState();
    session.preview({
      type: 'clips.setProperties',
      payload: {
        clipId: clip.id,
        time: shownTime(edit.document, playhead),
        values: { opacity: 0 },
      },
    });
    field.current?.focus({ preventScroll: true });
    field.current?.select();
    return () => session.preview(null);
  }, [session, clip.id]);

  if (clip.kind !== 'text') return null;
  const { text } = clip;
  const { settings } = document;
  // Todo se mide a 1080 líneas y se escala, como hace el motor: los saltos de línea coinciden.
  const layout = TEXT_LAYOUT_HEIGHT / settings.height;
  const style = { ...text, content: draft, box: null };
  const size = measureText(style, settings);
  const fontSize = text.size * TEXT_LAYOUT_HEIGHT;

  const close = () => {
    if (!discarded.current && draft !== text.content) {
      session.preview(null);
      session.execute({
        type: 'clips.setText',
        payload: { clipId: clip.id, changes: { content: draft } },
      });
    }
    onClose();
  };

  return (
    <textarea
      ref={field}
      aria-label={t.canvas.editText}
      data-canvas-text
      maxLength={MAX_TEXT_LENGTH}
      spellCheck={false}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onPointerDown={(event) => event.stopPropagation()}
      onBlur={close}
      onKeyDown={(event) => {
        // Mientras se compone un carácter, Escape e Intro son del método de escritura.
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Escape') discarded.current = true;
        else if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
        event.preventDefault();
        event.currentTarget.blur();
      }}
      className="absolute m-0 resize-none overflow-hidden border-0 p-0 whitespace-pre-wrap outline-2 outline-edge select-text"
      style={{
        left: view.left + box.center.x * view.scale,
        top: view.top + box.center.y * view.scale,
        // Un poco de aire: con el ancho justo, un redondeo partiría la línea.
        width: size.width * layout + 4,
        height: size.height * layout,
        font: cssFont(text, fontSize),
        lineHeight: text.lineHeight,
        letterSpacing: `${text.letterSpacing}em`,
        textAlign: text.align,
        color: text.color,
        caretColor: 'var(--color-edge)',
        background: text.box ?? 'transparent',
        transform: `translate(-50%, -50%) rotate(${box.rotation}deg) scale(${(view.scale / layout) * layer.placement.scale})`,
      }}
    />
  );
}
