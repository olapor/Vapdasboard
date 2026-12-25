'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { SubmitEvent } from 'react';
import {
  DEFAULT_SETTINGS,
  frameRateKey,
  MAX_NAME_LENGTH,
  parseFrameRateKey,
  projectNameSchema,
} from '@framecut/core';
import { projectRepository } from '@/data';
import { Button } from '@/ui/button';
import { Dialog } from '@/ui/dialog';
import { FORMATS, FRAME_RATE_OPTIONS } from './formats';
import { FrameShape } from './frame-shape';
import { createNewProject } from './project-operations';

interface NewProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function NewProjectDialog({ open, onOpenChange }: NewProjectDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Nuevo proyecto">
      <NewProjectForm />
    </Dialog>
  );
}

function NewProjectForm() {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string>();

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = projectNameSchema.safeParse(data.get('name'));
    const format = FORMATS.find((f) => f.id === data.get('format'));
    const frameRate = parseFrameRateKey(String(data.get('frameRate')));
    if (!name.success || !format || !frameRate) {
      setError('Escribe un nombre para el proyecto.');
      return;
    }
    setCreating(true);
    setError(undefined);
    try {
      const { width, height } = format;
      const project = await createNewProject(projectRepository, {
        name: name.data,
        settings: { width, height, frameRate },
      });
      router.push(`/editor/${project.id}`);
    } catch (cause) {
      console.error(cause);
      setCreating(false);
      setError('No se pudo guardar el proyecto en este navegador. Comprueba el espacio libre.');
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-5">
      <label className="flex flex-col gap-1.5 font-medium">
        Nombre
        <input
          name="name"
          defaultValue="Proyecto sin título"
          maxLength={MAX_NAME_LENGTH}
          autoComplete="off"
          onFocus={(event) => event.currentTarget.select()}
          className="field font-normal"
        />
      </label>

      <fieldset>
        <legend className="mb-1.5 font-medium">Formato</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {FORMATS.map((format, index) => (
            <label
              key={format.id}
              className="flex cursor-pointer flex-col gap-2 rounded-ctl bg-raised p-3 hover:bg-hover has-checked:outline-2 has-checked:outline-edge has-focus-visible:outline-2 has-focus-visible:outline-ink"
            >
              <input
                type="radio"
                name="format"
                value={format.id}
                defaultChecked={index === 0}
                className="sr-only"
              />
              <FrameShape width={format.width} height={format.height} className="h-10" />
              <span>
                <span className="block font-medium">
                  {format.name} <span className="font-normal text-muted">{format.ratio}</span>
                </span>
                <span className="block text-xs text-muted">
                  {format.width} × {format.height}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="flex flex-col gap-1.5 font-medium">
        Fotogramas por segundo
        <select
          name="frameRate"
          defaultValue={frameRateKey(DEFAULT_SETTINGS.frameRate)}
          className="field font-normal"
        >
          {FRAME_RATE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      <Button type="submit" disabled={creating} className="self-end">
        {creating ? 'Creando…' : 'Crear proyecto'}
      </Button>
    </form>
  );
}
