import { useEffect } from 'react';
import { cssFont } from '@framecut/engine';
import { useMessages } from '@/i18n';
import { TEMPLATES, templateSeconds } from './templates';
import type { Template } from './templates';

interface TemplatePickerProps {
  disabled: boolean;
  onPick: (template: Template) => void;
}

/** Montajes ya hechos, a los que solo les faltan los vídeos. */
export function TemplatePicker({ disabled, onPick }: TemplatePickerProps) {
  const t = useMessages();
  useEffect(() => {
    // Sin esto, cada plantilla se anunciaría con la letra del sistema.
    for (const { cover } of TEMPLATES) {
      void document.fonts.load(coverFont(cover.font)).catch(() => undefined);
    }
  }, []);
  return (
    <ul
      aria-label={t.projects.templates}
      className="-mx-4 flex [scrollbar-width:none] gap-3.5 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0"
    >
      {TEMPLATES.map((template) => {
        const { id, width, height, cover, scenes } = template;
        const [from, to] = cover.colors;
        return (
          <li key={id} className="shrink-0">
            <button
              type="button"
              disabled={disabled}
              onClick={() => onPick(template)}
              className="group flex flex-col gap-2 rounded-ctl text-left disabled:opacity-60"
            >
              <span
                aria-hidden="true"
                className="relative grid h-36 place-items-center overflow-hidden rounded-ctl px-2 text-center leading-tight text-ink transition-transform duration-200 group-hover:-translate-y-1"
                style={{
                  aspectRatio: `${width} / ${height}`,
                  background: `linear-gradient(135deg, ${from}, ${to})`,
                  font: coverFont(cover.font),
                }}
              >
                {t.templates.covers[id]}
                <span className="absolute inset-x-1.5 bottom-1.5 flex gap-0.5">
                  {scenes.map(({ bars }, index) => (
                    <span
                      key={index}
                      className="h-1 rounded-full bg-ink/80"
                      style={{ flexGrow: bars }}
                    />
                  ))}
                </span>
              </span>
              <span>
                <span className="block font-semibold">{t.templates.names[id]}</span>
                <span className="block text-xs text-muted">
                  {t.projects.templateParts(scenes.length, Math.round(templateSeconds(template)))}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const coverFont = (font: Parameters<typeof cssFont>[0]['font']) =>
  cssFont({ font, weight: 700, italic: false }, 15);
