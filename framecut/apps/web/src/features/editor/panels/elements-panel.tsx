import { useId, useRef, useState } from 'react';
import { create } from 'zustand';
import type { Element, MediaClip, ShapeElement } from '@framecut/core';
import { useMessages } from '@/i18n';
import { Checkbox } from '@/ui/checkbox';
import { ColorInput } from '@/ui/color-input';
import { ValueRow } from '../inspector/value-row';
import { drawingOf, DrawingPicture } from '../elements/drawing';
import { addElement, redrawElement } from '../elements/element-actions';
import { SHAPE_NAMES } from '../elements/shapes';
import { STICKER_NAMES } from '../elements/stickers';
import { LibraryTile, TILE_GRID_SMALL } from '../library/library-tile';
import { MotionCard } from '../library/motion-card';
import { PanelBody } from '../library/panel-body';
import { lookTargets } from '../library/targets';
import { useDocument, useEditor, useSession } from '../session/session-context';
import { PanelFrame } from './panel-frame';
import type { PanelProps } from './panel-frame';

type ShapeStyle = Pick<ShapeElement, 'fill' | 'stroke' | 'strokeWidth'>;

/** Colores de las próximas formas. Se recuerdan mientras dure la página. */
const useNextStyle = create<ShapeStyle>()(() => ({
  fill: '#ffb020',
  stroke: null,
  strokeWidth: 0.06,
}));

const styleOf = ({ fill, stroke, strokeWidth }: ShapeStyle): ShapeStyle => ({
  fill,
  stroke,
  strokeWidth,
});

export function ElementsPanel(props: PanelProps) {
  const t = useMessages();
  const labels = t.library.elements;
  const session = useSession();
  const next = useNextStyle();
  const [failed, setFailed] = useState(false);
  const selected = useSelectedElement();
  const shape = selected?.element.kind === 'shape' ? selected.element : undefined;

  const attempt = (work: Promise<void>) => {
    setFailed(false);
    work.catch((error: unknown) => {
      console.error(error);
      setFailed(true);
    });
  };
  const tile = (element: Element, name: string) => {
    const drawing = drawingOf(element);
    return (
      <LibraryTile
        key={name}
        name={name}
        square
        className="bg-raised group-hover:bg-hover"
        onPick={() => attempt(addElement(session, element, name))}
        onDropAt={({ time }) => attempt(addElement(session, element, name, time))}
      >
        {drawing && <DrawingPicture drawing={drawing} />}
      </LibraryTile>
    );
  };

  return (
    <PanelFrame id="elements" title={t.library.titles.elements} {...props}>
      <PanelBody hint={labels.hint}>
        {failed && (
          <p role="alert" className="text-danger">
            {labels.failed}
          </p>
        )}
        {shape && selected ? (
          <StyleCard
            // Otra forma, o la misma ya redibujada, empieza con sus propios valores.
            key={selected.clip.id + JSON.stringify(shape)}
            title={labels.editing(selected.name)}
            initial={styleOf(shape)}
            onCommit={(style) => {
              useNextStyle.setState(style);
              attempt(
                redrawElement(session, selected.clip.id, { ...shape, ...style }, selected.name),
              );
            }}
          />
        ) : (
          <StyleCard
            key="next"
            title={labels.style}
            initial={styleOf(next)}
            onChange={(style) => useNextStyle.setState(style)}
          />
        )}
        {selected && <MotionCard clip={selected.clip} />}
        <h3 className="font-semibold">{labels.shapes}</h3>
        <ul aria-label={labels.shapes} className={TILE_GRID_SMALL}>
          {SHAPE_NAMES.map((name) =>
            tile({ kind: 'shape', name, ...styleOf(next) }, labels.names[name]),
          )}
        </ul>
        <h3 className="font-semibold">{labels.stickers}</h3>
        <ul aria-label={labels.stickers} className={TILE_GRID_SMALL}>
          {STICKER_NAMES.map((name) => tile({ kind: 'sticker', name }, labels.stickerNames[name]))}
        </ul>
      </PanelBody>
    </PanelFrame>
  );
}

function useSelectedElement(): { clip: MediaClip; element: Element; name: string } | undefined {
  const clip = useEditor((state) =>
    state.selection?.kind === 'clips' && state.selection.ids.length === 1
      ? lookTargets(state)[0]
      : undefined,
  );
  const assets = useDocument((document) => document.assets);
  if (clip?.kind !== 'media') return undefined;
  const asset = assets[clip.assetId];
  return asset?.kind === 'image' && asset.element && asset.element.kind !== 'slot'
    ? { clip, element: asset.element, name: asset.name }
    : undefined;
}

interface StyleCardProps {
  title: string;
  initial: ShapeStyle;
  onChange?: (style: ShapeStyle) => void;
  onCommit?: (style: ShapeStyle) => void;
}

/** Relleno y borde. `onChange` llega en continuo y `onCommit`, al terminar de elegir. */
function StyleCard({ title, initial, onChange, onCommit }: StyleCardProps) {
  const labels = useMessages().library.elements;
  const [style, setStyle] = useState(initial);
  /** El último valor: al soltar, el repintado con él puede no haber llegado. */
  const latest = useRef(initial);
  const titleId = useId();
  const drag = (changes: Partial<ShapeStyle>) => {
    const changed = { ...latest.current, ...changes };
    latest.current = changed;
    setStyle(changed);
    onChange?.(changed);
    return changed;
  };
  const set = (changes: Partial<ShapeStyle>) => onCommit?.(drag(changes));
  const commit = () => onCommit?.(latest.current);
  return (
    <section
      aria-labelledby={titleId}
      className="flex shrink-0 flex-col gap-2 rounded-ctl bg-raised p-2.5"
    >
      <h3 id={titleId} className="font-semibold">
        {title}
      </h3>
      <div className="grid grid-cols-2 gap-x-3">
        <div>
          <Checkbox
            label={labels.fill}
            checked={style.fill !== null}
            // Sin relleno ni borde no se vería nada.
            onChange={(on) =>
              set(on ? { fill: '#ffb020' } : { fill: null, stroke: style.stroke ?? '#ffffff' })
            }
          />
          {style.fill && (
            <ColorInput
              aria-label={labels.fillColor}
              value={style.fill}
              onInput={(fill) => drag({ fill })}
              onCommit={commit}
            />
          )}
        </div>
        <div>
          <Checkbox
            label={labels.stroke}
            checked={style.stroke !== null}
            onChange={(on) =>
              set(on ? { stroke: '#ffffff' } : { stroke: null, fill: style.fill ?? '#ffb020' })
            }
          />
          {style.stroke && (
            <ColorInput
              aria-label={labels.strokeColor}
              value={style.stroke}
              onInput={(stroke) => drag({ stroke })}
              onCommit={commit}
            />
          )}
        </div>
      </div>
      {style.stroke && (
        <ValueRow
          label={labels.strokeWidth}
          value={Math.round(style.strokeWidth * 100)}
          min={1}
          max={30}
          onChange={(value) => drag({ strokeWidth: value / 100 })}
          onCommit={commit}
        />
      )}
    </section>
  );
}
