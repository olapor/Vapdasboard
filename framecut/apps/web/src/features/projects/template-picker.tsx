import { useEffect } from 'react';
import { cssFont } from '@framecut/engine';
import { useMessages } from '@/i18n';
import { FrameShape } from './frame-shape';
import { TEMPLATES, templateSeconds } from './templates';
import type { TemplateId } from './templates';

interface TemplatePickerProps {
  value: TemplateId | null;
  onChange: (value: TemplateId | null) => void;
}

const CARD =
  'flex cursor-pointer flex-col gap-2 rounded-ctl bg-raised p-2.5 hover:bg-hover has-checked:outline-2 has-checked:outline-edge has-focus-visible:outline-2 has-focus-visible:outline-ink';

/** Por dónde empezar: en blanco o con un montaje ya hecho. */
export function TemplatePicker({ value, onChange }: TemplatePickerProps) {
  const t = useMessages();
  useEffect(() => {
    // Sin esto, cada plantilla se anunciaría con la letra del sistema.
    for (const { cover } of TEMPLATES) {
      void document.fonts.load(coverFont(cover.font)).catch(() => undefined);
    }
  }, []);
  return (
    <fieldset>
      <legend className="mb-1.5 font-medium">{t.templates.start}</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <label className={CARD}>
          <input
            type="radio"
            name="template"
            value=""
            checked={value === null}
            onChange={() => onChange(null)}
            className="sr-only"
          />
          <FrameShape width={16} height={9} className="h-24" />
          <span>
            <span className="block font-medium">{t.templates.blank}</span>
            <span className="block text-xs text-muted">{t.templates.blankHint}</span>
          </span>
        </label>
        {TEMPLATES.map((template) => {
          const { id, width, height, cover, scenes } = template;
          const [from, to] = cover.colors;
          return (
            <label key={id} className={CARD}>
              <input
                type="radio"
                name="template"
                value={id}
                checked={value === id}
                onChange={() => onChange(id)}
                className="sr-only"
              />
              <FrameShape width={width} height={height} className="h-24">
                <span
                  aria-hidden="true"
                  className="relative grid size-full place-items-center overflow-hidden text-center leading-tight text-ink"
                  style={{
                    background: `linear-gradient(135deg, ${from}, ${to})`,
                    font: coverFont(cover.font),
                  }}
                >
                  {t.templates.covers[id]}
                  <span className="absolute inset-x-1 bottom-1 flex gap-0.5">
                    {scenes.map(({ bars }, index) => (
                      <span key={index} className="h-1 bg-ink/80" style={{ flexGrow: bars }} />
                    ))}
                  </span>
                </span>
              </FrameShape>
              <span>
                <span className="block font-medium">{t.templates.names[id]}</span>
                <span className="block text-xs text-muted">
                  {t.templates.summary(
                    width > height ? '16:9' : '9:16',
                    scenes.length,
                    Math.round(templateSeconds(template)),
                  )}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

const coverFont = (font: Parameters<typeof cssFont>[0]['font']) =>
  cssFont({ font, weight: 700, italic: false }, 13);
