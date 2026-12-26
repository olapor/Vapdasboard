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
import { mediaStore, projectRepository } from '@/data';
import { useLocale, useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Dialog } from '@/ui/dialog';
import { FORMATS, frameRateOptions } from './formats';
import { FrameShape } from './frame-shape';
import { createNewProject } from './project-operations';
import { TemplatePicker } from './template-picker';
import { createFromTemplate, TEMPLATES } from './templates';
import type { TemplateId } from './templates';

interface NewProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function NewProjectDialog({ open, onOpenChange }: NewProjectDialogProps) {
  const t = useMessages();
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t.projects.create}>
      <NewProjectForm />
    </Dialog>
  );
}

function NewProjectForm() {
  const router = useRouter();
  const locale = useLocale();
  const t = useMessages();
  const [creating, setCreating] = useState(false);
  const [templateId, setTemplateId] = useState<TemplateId | null>(null);
  const template = TEMPLATES.find(({ id }) => id === templateId);
  const [error, setError] = useState<string>();

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = projectNameSchema.safeParse(data.get('name'));
    const format = FORMATS.find((f) => f.id === data.get('format'));
    const frameRate = parseFrameRateKey(String(data.get('frameRate')));
    if (!name.success || !frameRate || (!format && !template)) {
      setError(t.form.nameMissing);
      return;
    }
    setCreating(true);
    setError(undefined);
    try {
      if (template) {
        const options = { name: name.data, frameRate };
        const id = await createFromTemplate(template, options, t, projectRepository, mediaStore);
        router.push(`/editor/${id}`);
      } else if (format) {
        const { width, height } = format;
        const project = await createNewProject(projectRepository, {
          name: name.data,
          settings: { width, height, frameRate },
        });
        router.push(`/editor/${project.id}`);
      }
    } catch (cause) {
      console.error(cause);
      setCreating(false);
      setError(template ? t.templates.failed : t.form.createFailed);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-5">
      <label className="flex flex-col gap-1.5 font-medium">
        {t.form.name}
        <input
          name="name"
          defaultValue={t.form.untitled}
          maxLength={MAX_NAME_LENGTH}
          autoComplete="off"
          onFocus={(event) => event.currentTarget.select()}
          className="field font-normal"
        />
      </label>

      <TemplatePicker value={templateId} onChange={setTemplateId} />

      {template ? (
        <p className="text-muted">{t.templates.fixed}</p>
      ) : (
        <fieldset>
          <legend className="mb-1.5 font-medium">{t.form.format}</legend>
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
                    {t.formats[format.id]}{' '}
                    <span className="font-normal text-muted">{format.ratio}</span>
                  </span>
                  <span className="block text-xs text-muted">
                    {format.width} × {format.height}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <label className="flex flex-col gap-1.5 font-medium">
        {t.form.frameRate}
        <select
          name="frameRate"
          defaultValue={frameRateKey(DEFAULT_SETTINGS.frameRate)}
          className="field font-normal"
        >
          {frameRateOptions(locale).map((option) => (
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
        {!creating ? t.form.submit : template ? t.templates.preparing : t.form.creating}
      </Button>
    </form>
  );
}
