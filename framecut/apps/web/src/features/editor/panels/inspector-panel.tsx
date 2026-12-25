import { useEffect, useRef } from 'react';
import {
  dimensionSchema,
  findClip,
  frameRateKey,
  MAX_DIMENSION,
  MIN_DIMENSION,
  parseFrameRateKey,
} from '@framecut/core';
import { FORMATS, frameRateOptions } from '@/features/projects/formats';
import { useLocale, useMessages } from '@/i18n';
import { CommitInput } from '@/ui/commit-input';
import { Field } from '@/ui/field';
import { AssetInspector } from '../media/asset-inspector';
import { useDocument, useEditor, useSession } from '../session/session-context';
import { ClipInspector, MultiClipInspector } from '../timeline/clip-inspector';
import { PanelFrame } from './panel-frame';
import type { PanelProps } from './panel-frame';

export function InspectorPanel(props: PanelProps) {
  const t = useMessages();
  return (
    <PanelFrame id="inspector" title={t.inspector.title} {...props}>
      <div className="min-h-0 grow overflow-y-auto p-3">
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
    if (asset) return <AssetInspector asset={asset} />;
  }
  if (selection?.kind === 'clips') {
    const found = selection.ids
      .map((id) => findClip(document, id))
      .filter((item) => item !== undefined);
    const [first] = found;
    const asset = first && document.assets[first.clip.assetId];
    if (found.length > 1) return <MultiClipInspector count={found.length} />;
    if (asset) {
      return (
        // La clave descarta lo que se estuviera escribiendo al pasar a otro clip.
        <ClipInspector key={first.clip.id} clip={first.clip} track={first.track} asset={asset} />
      );
    }
  }
  return (
    <>
      <h3 className="mb-3 text-base font-semibold">{t.inspector.projectSettings}</h3>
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
      <Field label={t.form.format}>
        {(id) => (
          <select
            id={id}
            className="field"
            value={format?.id ?? 'custom'}
            onChange={(event) => {
              const next = FORMATS.find((f) => f.id === event.target.value);
              if (!next) return;
              const { width, height } = next;
              session.execute({ type: 'project.updateSettings', payload: { width, height } });
            }}
          >
            {!format && <option value="custom">{t.formats.custom}</option>}
            {FORMATS.map((f) => (
              <option key={f.id} value={f.id}>
                {t.formats[f.id]} ({f.ratio})
              </option>
            ))}
          </select>
        )}
      </Field>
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
        {(id) => <BackgroundInput id={id} value={settings.background} />}
      </Field>
    </div>
  );
}

function BackgroundInput({ id, value }: { id: string; value: string }) {
  const session = useSession();
  const ref = useRef<HTMLInputElement>(null);

  // El evento nativo `change` se emite una vez, al terminar de elegir. React lo confunde con
  // `input`, que llega en continuo, así que hay que escucharlo directamente.
  useEffect(() => {
    const input = ref.current;
    input?.addEventListener('change', session.closeGesture);
    return () => input?.removeEventListener('change', session.closeGesture);
  }, [session]);

  return (
    <input
      id={id}
      ref={ref}
      type="color"
      className="field p-1"
      value={value}
      onInput={(event) =>
        session.execute(
          { type: 'project.updateSettings', payload: { background: event.currentTarget.value } },
          { mergeKey: 'background' },
        )
      }
      onChange={() => undefined}
    />
  );
}
