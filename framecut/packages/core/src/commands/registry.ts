import type { Draft } from 'immer';
import { z } from 'zod';
import { projectNameSchema, projectSettingsSchema } from '../project/schema';
import type { ProjectDocument } from '../project/schema';

interface CommandDefinition<Schema extends z.ZodType> {
  /** Texto para «Deshacer …» y «Rehacer …». */
  label: string;
  payload: Schema;
  apply: (draft: Draft<ProjectDocument>, payload: z.output<Schema>) => void;
}

function define<Schema extends z.ZodType>(definition: CommandDefinition<Schema>) {
  return definition;
}

export const commandRegistry = {
  'project.rename': define({
    label: 'cambiar nombre',
    payload: z.strictObject({ name: projectNameSchema }),
    apply: (draft, { name }) => {
      draft.name = name;
    },
  }),
  'project.updateSettings': define({
    label: 'cambiar ajustes del proyecto',
    payload: projectSettingsSchema.partial(),
    apply: (draft, changes) => {
      const { frameRate, ...rest } = changes;
      for (const [key, value] of Object.entries(rest)) {
        if (value !== undefined) Object.assign(draft.settings, { [key]: value });
      }
      // Campo a campo: reasignar el objeto generaría un cambio aunque el valor fuese el mismo.
      if (frameRate) Object.assign(draft.settings.frameRate, frameRate);
    },
  }),
};

type Registry = typeof commandRegistry;
export type CommandType = keyof Registry;

/** Objeto serializable que describe un cambio en el proyecto. */
export type Command = {
  [T in CommandType]: { type: T; payload: z.input<Registry[T]['payload']> };
}[CommandType];
