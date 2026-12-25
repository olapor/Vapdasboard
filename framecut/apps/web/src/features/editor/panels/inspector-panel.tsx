import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import {
  dimensionSchema,
  frameRateKey,
  MAX_DIMENSION,
  MIN_DIMENSION,
  parseFrameRateKey,
} from '@framecut/core';
import { FORMATS, FRAME_RATE_OPTIONS } from '@/features/projects/formats';
import { CommitInput } from '@/ui/commit-input';
import { useDocument, useSession } from '../session/session-context';
import { PanelFrame } from './panel-frame';
import type { PanelProps } from './panel-frame';

export function InspectorPanel(props: PanelProps) {
  return (
    <PanelFrame id="inspector" title="Inspector" {...props}>
      <div className="min-h-0 grow overflow-y-auto p-3">
        <h3 className="mb-3 text-base font-semibold">Ajustes del proyecto</h3>
        <ProjectSettingsForm />
      </div>
    </PanelFrame>
  );
}

function ProjectSettingsForm() {
  const session = useSession();
  const settings = useDocument((document) => document.settings);
  const format = FORMATS.find((f) => f.width === settings.width && f.height === settings.height);

  const commitDimension = (key: 'width' | 'height') => (text: string) => {
    const value = dimensionSchema.safeParse(Number(text));
    if (!value.success) {
      return `Usa un número par entre ${MIN_DIMENSION} y ${MAX_DIMENSION}.`;
    }
    session.execute({ type: 'project.updateSettings', payload: { [key]: value.data } });
    return undefined;
  };

  return (
    <div className="flex flex-col gap-4">
      <Field label="Formato">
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
            {!format && <option value="custom">Personalizado</option>}
            {FORMATS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name} ({f.ratio})
              </option>
            ))}
          </select>
        )}
      </Field>
      <div className="grid grid-cols-2 items-start gap-3">
        <Field label="Ancho (px)">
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
        <Field label="Alto (px)">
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
      <Field label="Fotogramas por segundo">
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
            {FRAME_RATE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="Color de fondo">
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

interface FieldProps {
  label: string;
  children: (id: string) => ReactNode;
}

/** La etiqueta no envuelve al control: si lo hiciera, el mensaje de error pasaría a ser su nombre. */
function Field({ label, children }: FieldProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-muted">
        {label}
      </label>
      {children(id)}
    </div>
  );
}
