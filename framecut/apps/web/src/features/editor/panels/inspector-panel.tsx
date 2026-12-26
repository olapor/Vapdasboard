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
import { ColorInput } from '@/ui/color-input';
import { CommitInput } from '@/ui/commit-input';
import { Field } from '@/ui/field';
import { TransitionInspector } from '../inspector/transition-inspector';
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
