import { useState } from 'react';
import {
  dimensionSchema,
  findClip,
  frameRateKey,
  MAX_DIMENSION,
  MIN_DIMENSION,
  parseFrameRateKey,
} from '@framecut/core';
import { FORMATS, frameRateOptions } from '@/features/projects/formats';
import type { Format } from '@/features/projects/formats';
import { useLocale, useMessages } from '@/i18n';
import { ColorInput } from '@/ui/color-input';
import { CommitInput } from '@/ui/commit-input';
import { cx } from '@/ui/cx';
import { Field } from '@/ui/field';
import { SlidersHorizontal } from '@/ui/icons';
import { TransitionInspector } from '../inspector/transition-inspector';
import { AssetInspector } from '../media/asset-inspector';
import { useDocument, useEditor, useSession } from '../session/session-context';
import { ClipInspector, MultiClipInspector } from '../timeline/clip-inspector';
import { PanelFrame } from './panel-frame';
import type { PanelProps } from './panel-frame';

export function InspectorPanel(props: PanelProps) {
  const t = useMessages();
  return (
    <PanelFrame id="inspector" title={t.inspector.title} titleHidden {...props}>
      <div className="min-h-0 grow overflow-y-auto p-4">
        <SelectionInspector />
      </div>
    </PanelFrame>
  );
}

/** Deshacer puede retirar lo seleccionado; en ese caso se muestran los ajustes del proyecto. */
function SelectionInspector() {
  const t = useMessages();
  const selection = useEditor((state) => state.selection);
  const document = useDocument((current) => current);

  if (selection?.kind === 'asset') {
    const asset = document.assets[selection.id];
    if (asset) return <AssetInspector key={asset.id} asset={asset} />;
  }
  if (selection?.kind === 'clips') {
    const found = selection.ids
      .map((id) => findClip(document, id))
      .filter((item) => item !== undefined);
    const [first] = found;
    if (found.length > 1) return <MultiClipInspector count={found.length} />;
    if (first) {
      const { clip, track } = first;
      const asset = clip.kind === 'media' ? document.assets[clip.assetId] : undefined;
      // La clave descarta lo que se estuviera escribiendo al pasar a otro clip.
      return <ClipInspector key={clip.id} clip={clip} track={track} asset={asset} />;
    }
  }
  if (selection?.kind === 'transition') {
    const found = findClip(document, selection.from);
    const transition = found?.track.transitions.find(({ from }) => from === selection.from);
    const next = found?.track.clips[found.index + 1];
    if (transition && next) {
      const { clip, track } = found;
      return (
        <TransitionInspector
          key={clip.id}
          transition={transition}
          track={track}
          from={clip}
          to={next}
        />
      );
    }
  }
  return (
    <>
      <h3 className="mb-4 font-wide text-lg">{t.inspector.projectSettings}</h3>
      <ProjectSettingsForm />
    </>
  );
}

function ProjectSettingsForm() {
  const locale = useLocale();
  const t = useMessages();
  const session = useSession();
  const settings = useDocument((document) => document.settings);
  const format = FORMATS.find((f) => f.width === settings.width && f.height === settings.height);
  const [other, setOther] = useState(false);
  const custom = other || !format;

  const commitDimension = (key: 'width' | 'height') => (text: string) => {
    const value = dimensionSchema.safeParse(Number(text));
    if (!value.success) {
      return t.inspector.dimensionError(MIN_DIMENSION, MAX_DIMENSION);
    }
    session.execute({ type: 'project.updateSettings', payload: { [key]: value.data } });
    return undefined;
  };

  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label={t.form.format} className="grid grid-cols-3 gap-2">
        {FORMATS.map((option) => (
          <FormatButton
            key={option.id}
            format={option}
            name={t.formats[option.id]}
            pressed={!custom && option === format}
            onClick={() => {
              const { width, height } = option;
              setOther(false);
              session.execute({ type: 'project.updateSettings', payload: { width, height } });
            }}
          />
        ))}
        <button
          type="button"
          aria-pressed={custom}
          onClick={() => setOther(true)}
          className={cx(FORMAT_BUTTON, custom ? 'bg-ink text-well' : 'bg-raised text-ink')}
        >
          <SlidersHorizontal className="size-6" aria-hidden="true" />
          <span className="text-xs font-semibold">{t.formats.custom}</span>
        </button>
      </div>
      {custom && (
        <div className="grid grid-cols-2 items-start gap-3">
          <Field label={t.inspector.width}>
            {(id) => (
              <CommitInput
                id={id}
                className="field tabular-nums"
                inputMode="numeric"
                value={String(settings.width)}
                onCommit={commitDimension('width')}
              />
            )}
          </Field>
          <Field label={t.inspector.height}>
            {(id) => (
              <CommitInput
                id={id}
                className="field tabular-nums"
                inputMode="numeric"
                value={String(settings.height)}
                onCommit={commitDimension('height')}
              />
            )}
          </Field>
        </div>
      )}
      <Field label={t.form.frameRate}>
        {(id) => (
          <select
            id={id}
            className="field"
            value={frameRateKey(settings.frameRate)}
            onChange={(event) => {
              const frameRate = parseFrameRateKey(event.target.value);
              if (frameRate) {
                session.execute({ type: 'project.updateSettings', payload: { frameRate } });
              }
            }}
          >
            {frameRateOptions(locale).map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={t.inspector.background}>
        {(id) => (
          <ColorInput
            id={id}
            value={settings.background}
            onInput={(background) =>
              session.execute(
                { type: 'project.updateSettings', payload: { background } },
                { mergeKey: 'background' },
              )
            }
            onCommit={session.closeGesture}
          />
        )}
      </Field>
    </div>
  );
}

const FORMAT_BUTTON =
  'flex h-24 flex-col items-center justify-end gap-1.5 rounded-ctl pb-2 transition hover:brightness-125 active:scale-95';

interface FormatButtonProps {
  format: Format;
  name: string;
  pressed: boolean;
  onClick: () => void;
}

/** La forma dice el formato antes que el número. */
function FormatButton({ format, name, pressed, onClick }: FormatButtonProps) {
  const { ratio, width, height } = format;
  return (
    <button
      type="button"
      title={`${width} × ${height}`}
      aria-pressed={pressed}
      onClick={onClick}
      className={cx(FORMAT_BUTTON, pressed ? 'bg-ink text-well' : 'bg-raised text-ink')}
    >
      <span className="grid h-9 place-items-center">
        <span
          className="rounded-[3px] border-2 border-current"
          style={{ aspectRatio: `${width} / ${height}`, [width > height ? 'width' : 'height']: 34 }}
        />
      </span>
      <span className="text-center text-xs leading-tight font-semibold">
        {name} <span className="font-medium tabular-nums opacity-75">{ratio}</span>
      </span>
    </button>
  );
}
