import type { Draft } from 'immer';
import { z } from 'zod';
import { assetSchema } from '../project/asset';
import { projectNameSchema, projectSettingsSchema } from '../project/schema';
import type { ProjectDocument } from '../project/schema';

interface CommandDefinition<Schema extends z.ZodType> {
  payload: Schema;
  apply: (draft: Draft<ProjectDocument>, payload: z.output<Schema>) => void;
}

function define<Schema extends z.ZodType>(definition: CommandDefinition<Schema>) {
  return definition;
}

export const commandRegistry = {
  'project.rename': define({
    payload: z.strictObject({ name: projectNameSchema }),
    apply: (draft, { name }) => {
      draft.name = name;
    },
  }),
  'project.updateSettings': define({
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
  'assets.add': define({
    payload: z.strictObject({ assets: z.array(assetSchema) }),
    apply: (draft, { assets }) => {
      for (const asset of assets) draft.assets[asset.id] ??= asset;
    },
  }),
  'assets.remove': define({
    payload: z.strictObject({ ids: z.array(z.string()) }),
    apply: (draft, { ids }) => {
      for (const id of ids) Reflect.deleteProperty(draft.assets, id);
    },
  }),
};

type Registry = typeof commandRegistry;
export type CommandType = keyof Registry;

/** Objeto serializable que describe un cambio en el proyecto. */
export type Command = {
  [T in CommandType]: { type: T; payload: z.input<Registry[T]['payload']> };
}[CommandType];
